import { lowerBound } from './game.js';

const LEAD_SECONDS = 0.08;
const KEY_LEAD_SECONDS = 0.003;
const LOOKAHEAD_SECONDS = 0.25;

export async function resumeAudio(context, timeoutMs = 3000) {
  if (context.state === 'running') return;
  let timer;
  try {
    await Promise.race([context.resume(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('音声の再開がタイムアウトしました。もう一度「再開」を押してください。')), timeoutMs);
    })]);
    if (context.state !== 'running') throw new Error('音声が中断中です。もう一度「再開」を押してください。');
  } finally { clearTimeout(timer); }
}

export function segment(event, from, end) {
  const first = Math.max(event.frame, from);
  const last = Math.min(event.frame + event.length, end);
  return last > first ? { frame: first, start: event.start + first - event.frame, length: last - first } : null;
}

export function plannedEvents(song, mode, manual = []) {
  const background = { frame: 0, file: song.background, start: 0, length: song.duration, gain: 1 };
  if (mode === 'auto') return [background, ...song.notes.map(note => keyEvent(note, note.playback))];
  return mode === 'manual' ? [background, ...manual] : [background];
}

function keyEvent(note, frame) {
  return { noteId: note.id, frame, file: note.key.file, start: note.start, length: note.length, gain: note.gain };
}

export function makeBuffers(context, song) {
  const buffers = new Map();
  for (const [file, channels] of song.audio) {
    const buffer = context.createBuffer(song.channels, channels[0].length, song.rate);
    channels.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
    buffers.set(file, buffer);
  }
  return buffers;
}

function schedule(context, output, buffers, rate, event, clip, when, nodes) {
  const node = context.createBufferSource();
  node.buffer = buffers.get(event.file);
  if (event.gain === 1) node.connect(output);
  else {
    const gain = context.createGain();
    gain.gain.value = event.gain;
    node.connect(gain);
    gain.connect(output);
    node.onended = () => gain.disconnect();
    if (nodes) nodes.set(node, gain);
  }
  if (nodes && !nodes.has(node)) nodes.set(node, null);
  const finished = node.onended;
  node.onended = () => { finished?.(); node.disconnect(); nodes?.delete(node); };
  node.start(when, clip.start / rate, clip.length / rate);
}

export class AudioTransport {
  constructor(context, song, onState = () => {}, buffers = makeBuffers(context, song)) {
    this.context = context;
    this.song = song;
    this.onState = onState;
    this.buffers = buffers;
    this.nodes = new Map();
    this.state = 'ready';
    this.offset = 0;
    this.generation = 0;
    this.manual = [];
    this.auto = song.notes.map(note => keyEvent(note, note.playback)).sort((a, b) => a.frame - b.frame);
    this.autoTail = this.auto.reduce((longest, item) => Math.max(longest, item.length), 0);
    this.scheduled = 0;
    this.late = 0;
    this.peakNodes = 0;
    this.volume = 0.75;
    this.contextChange = () => {
      if (this.context.state !== 'running' && this.state === 'playing') this.pause('interrupted', `audio-${this.context.state}`);
    };
    context.addEventListener?.('statechange', this.contextChange);
  }

  get frame() {
    if (this.state !== 'playing') return this.offset;
    return Math.min(this.song.duration, this.offset + Math.max(0, Math.floor((this.context.currentTime - this.anchor) * this.song.rate + 1e-7)));
  }

  get started() { return this.state === 'playing' && this.context.state === 'running' && this.context.currentTime >= this.anchor; }

  setState(state, reason = null) { this.state = state; this.onState(state, reason); }

  reserve(event, clip) {
    schedule(this.context, this.master, this.buffers, this.song.rate, event, clip,
      this.anchor + (clip.frame - this.offset) / this.song.rate, this.nodes);
    this.scheduled++;
    this.peakNodes = Math.max(this.peakNodes, this.nodes.size);
  }

  pump() {
    if (this.context.state !== 'running' || !this.master) return;
    const relative = this.context.currentTime - this.anchor;
    const rate = this.song.rate;
    const horizon = this.offset + Math.floor((relative + LOOKAHEAD_SECONDS) * rate);
    const safe = this.offset + Math.max(0, Math.ceil((relative + KEY_LEAD_SECONDS) * rate));
    while (this.cursor < this.auto.length && this.auto[this.cursor].frame <= horizon) {
      const event = this.auto[this.cursor++];
      const intended = Math.max(event.frame, this.offset);
      if (event.frame + event.length <= this.offset) continue;
      if (safe > intended) this.late++;
      const clip = segment(event, safe, this.song.duration);
      if (clip) this.reserve(event, clip);
    }
  }

  async play(mode) {
    if (this.state === 'playing' || this.state === 'starting') return;
    const prior = this.state;
    const token = ++this.generation;
    this.setState('starting');
    try {
      if (this.context.state !== 'running') await resumeAudio(this.context);
      if (this.generation !== token) return;
      if (this.context.state !== 'running') { this.setState('interrupted'); return; }
      this.mode = mode;
      this.master = this.context.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.context.destination);
      const rate = this.context.sampleRate;
      this.anchor = Math.ceil((this.context.currentTime + LEAD_SECONDS) * rate) / rate;
      for (const event of plannedEvents(this.song, mode === 'auto' ? 'background' : mode, this.manual)) {
        const clip = segment(event, this.offset, this.song.duration);
        if (clip) this.reserve(event, clip);
      }
      if (mode === 'auto') {
        this.cursor = lowerBound(this.auto, this.offset - this.autoTail, event => event.frame);
        this.pump();
        this.scheduleTimer = setInterval(() => this.pump(), 25);
      }
      this.setState('playing');
    } catch (error) {
      if (this.generation !== token) return;
      this.clear();
      this.setState(prior);
      throw error;
    }
  }

  setVolume(value) {
    this.volume = value;
    if (this.master) this.master.gain.setTargetAtTime(value, this.context.currentTime, 0.008);
  }

  hit(notes) {
    if (!this.started) return [];
    const now = this.context.currentTime;
    const rate = this.song.rate;
    const requested = this.offset + Math.max(0, Math.ceil((now + KEY_LEAD_SECONDS - this.anchor) * rate));
    const when = this.anchor + (requested - this.offset) / rate;
    const events = [];
    for (const note of notes) {
      const event = keyEvent(note, requested);
      const clip = segment(event, requested, this.song.duration);
      if (clip) {
        this.reserve(event, clip);
        this.manual.push(event);
        events.push({ noteId: note.id, scheduledFrame: requested, scheduledContextTime: when, schedulingLeadMs: (when - now) * 1000 });
      }
    }
    return events;
  }

  pause(state = 'paused', reason = null) {
    if (this.state !== 'playing' && this.state !== 'starting') return;
    this.offset = this.frame;
    ++this.generation;
    this.clear();
    this.setState(state, reason);
  }

  clear() {
    clearInterval(this.scheduleTimer);
    for (const [node, gain] of this.nodes) {
      node.onended = null;
      node.stop();
      node.disconnect();
      gain?.disconnect();
    }
    this.nodes.clear();
    this.master?.disconnect();
    this.master = null;
  }

  reset() {
    ++this.generation;
    this.clear();
    this.manual = [];
    this.scheduled = this.late = this.peakNodes = 0;
    this.offset = 0;
    this.setState('ready');
  }

  finish() {
    this.clear();
    this.offset = this.song.duration;
    this.setState('ended');
  }

  dispose() {
    this.context.removeEventListener?.('statechange', this.contextChange);
    this.reset();
  }

  replaceContext(context) {
    this.pause('interrupted', 'audio-context-replaced');
    const buffers = makeBuffers(context, this.song);
    this.context.removeEventListener?.('statechange', this.contextChange);
    this.context = context;
    this.buffers = buffers;
    this.context.addEventListener?.('statechange', this.contextChange);
  }
}

export function estimateInput(performanceMs, timestamp, frame, rate) {
  const delay = performanceMs - timestamp;
  const handlerDelayMs = Number.isFinite(delay) && delay >= 0 && delay <= 5000 ? delay : null;
  return { frame: Math.max(0, frame - Math.round((handlerDelayMs ?? 0) * rate / 1000)), handlerDelayMs };
}

export async function measureOffline(song, rate = song.rate) {
  if (!song.autoReference) throw new Error('比較用のオート再構成WAVがありません。');
  const Offline = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  if (!Offline) throw new Error('オフライン音声レンダリングは利用できません。');
  const length = Math.ceil(song.duration * rate / song.rate);
  async function render(events) {
    const context = new Offline(song.channels, length, rate);
    const buffers = makeBuffers(context, song);
    for (const event of events) {
      const clip = segment(event, 0, song.duration);
      if (clip) schedule(context, context.destination, buffers, song.rate, event, clip, clip.frame / song.rate);
    }
    return context.startRendering();
  }
  const expected = await render([{ file: song.autoReference, frame: 0, start: 0, length: song.duration, gain: 1 }]);
  const actual = await render(plannedEvents(song, 'auto'));
  let maximum = 0, squared = 0, peak = 0, clipped = 0;
  for (let channel = 0; channel < song.channels; channel++) {
    const target = expected.getChannelData(channel);
    const played = actual.getChannelData(channel);
    for (let index = 0; index < length; index++) {
      const error = played[index] - target[index];
      maximum = Math.max(maximum, Math.abs(error));
      squared += error * error;
      peak = Math.max(peak, Math.abs(played[index]));
      if (Math.abs(played[index]) > 1) clipped++;
    }
  }
  return { rate, maximum, rms: Math.sqrt(squared / (length * song.channels)), peak, clipped };
}
