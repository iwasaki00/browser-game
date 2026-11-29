import { clamp, clipSpan } from './processing.js';

function makeBuffer(context, channels, rate) {
  const buffer = context.createBuffer(channels.length, channels[0].length, rate);
  channels.forEach((samples, index) => buffer.copyToChannel(samples, index));
  return buffer;
}

class AudioGraph {
  constructor(context, mix) {
    this.context = context;
    this.mix = mix;
    this.master = context.createGain();
    this.master.gain.value = mix.masterGain;
    this.master.connect(context.destination);
    this.background = context.createGain();
    this.background.gain.value = mix.backgroundGain;
    this.background.connect(this.master);
    this.buffers = new Map();
    this.active = new Set();
  }

  prepare(mode, from, to) {
    const base = mode === 'original' ? this.mix.channels : this.mix.background;
    this.buffers.set(base, makeBuffer(this.context, base, this.mix.sampleRate));
    if (mode !== 'auto' && mode !== 'manual') return;
    for (const clip of this.mix.clips) {
      if (clipSpan(clip.start, clip.size, from, to)) {
        this.buffers.set(clip.channels, makeBuffer(this.context, clip.channels, this.mix.sampleRate));
      }
    }
  }

  schedule(channels, start, from, to, anchor, destination = this.master, onEnded) {
    const span = clipSpan(start, channels[0].length, from, to);
    if (!span) return;
    const rate = this.mix.sampleRate;
    if (!this.buffers.has(channels)) this.buffers.set(channels, makeBuffer(this.context, channels, rate));
    const node = this.context.createBufferSource();
    node.buffer = this.buffers.get(channels);
    node.connect(destination);
    this.active.add(node);
    node.onended = () => {
      this.active.delete(node);
      node.disconnect();
      onEnded?.();
    };
    node.start((anchor + span.first - from) / rate, span.offset / rate, span.length / rate);
  }

  scheduleRange(mode, from, to, anchor, events = [], onEnded) {
    const original = mode === 'original';
    this.schedule(original ? this.mix.channels : this.mix.background, 0, from, to, anchor,
      original ? this.master : this.background, onEnded);
    if (mode === 'auto') {
      for (const clip of this.mix.clips) this.schedule(clip.channels, clip.start, from, to, anchor);
    }
    if (mode === 'manual') {
      for (const { clip, start } of events) this.schedule(clip.channels, start, from, to, anchor);
    }
  }

  dispose() {
    for (const node of this.active) {
      node.onended = null;
      node.stop();
      node.disconnect();
    }
    this.active.clear();
    this.background.disconnect();
    this.master.disconnect();
    this.buffers.clear();
  }
}

export async function renderWebAudio(mix, mode, from, to, events = []) {
  const Context = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  if (!Context) throw new Error('このブラウザではオフライン描画を利用できません。');
  const context = new Context(mix.channels.length, to - from, mix.sampleRate);
  const graph = new AudioGraph(context, mix);
  try {
    graph.scheduleRange(mode, from, to, 0, events);
    const rendered = await context.startRendering();
    return mix.channels.map((_, c) => rendered.getChannelData(c));
  } finally {
    graph.dispose();
  }
}

export class Transport {
  constructor(context, onChange) {
    this.context = context;
    this.onChange = onChange;
    this.state = 'stopped';
    this.position = 0;
    this.events = [];
  }

  configure(mix, mode, from, to) {
    this.dispose();
    Object.assign(this, { mix, mode, from, to, position: from, events: [], state: 'stopped' });
    this.onChange();
  }

  get clockFrame() {
    return Math.floor(this.context.currentTime * this.mix.sampleRate);
  }

  get frame() {
    if (this.state !== 'playing') return this.position;
    return clamp(this.position + this.clockFrame - this.anchor, this.position, this.to);
  }

  dispose() {
    this.graph?.dispose();
    this.graph = null;
  }

  play() {
    if (this.state === 'playing') return;
    if (this.position >= this.to) this.stop();
    const graph = new AudioGraph(this.context, this.mix);
    this.graph = graph;
    try {
      graph.prepare(this.mode, this.position, this.to);
      this.anchor = this.clockFrame + Math.ceil(0.075 * this.mix.sampleRate);
      this.state = 'playing';
      graph.scheduleRange(this.mode, this.position, this.to, this.anchor, this.events, () => {
        if (this.graph !== graph) return;
        this.position = this.to;
        this.state = 'ended';
        this.dispose();
        this.onChange();
      });
    } catch (error) {
      this.stop();
      throw error;
    }
    this.onChange();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.position = this.frame;
    this.state = 'paused';
    this.dispose();
    this.onChange();
  }

  stop() {
    this.dispose();
    this.position = this.from;
    this.state = 'stopped';
    this.events = [];
    this.onChange();
  }

  hit(lane) {
    if (this.state !== 'playing' || this.mode !== 'manual' || this.clockFrame < this.anchor) return null;
    const at = this.frame;
    const rate = this.mix.sampleRate;
    const available = this.mix.clips.filter(clip => clip.lane === lane && clip.start >= this.from && clip.start < this.to
      && !this.events.some(event => event.clip === clip));
    let nearest = null;
    for (const clip of available) {
      if (!nearest || Math.abs(clip.start - at) < Math.abs(nearest.start - at)) nearest = clip;
    }
    if (!nearest || Math.abs(nearest.start - at) > rate * 0.18) return null;
    const start = this.frame + Math.ceil(0.012 * rate);
    if (start >= this.to) return null;
    this.graph.schedule(nearest.channels, start, this.position, this.to, this.anchor);
    const event = { clip: nearest, start, inputDeltaMs: (at - nearest.start) * 1000 / rate };
    this.events.push(event);
    this.onChange();
    return event;
  }
}
