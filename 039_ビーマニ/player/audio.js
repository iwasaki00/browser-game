import { lowerBound } from './game.js';

const LEAD_SECONDS = 0.08;
const KEY_LEAD_SECONDS = 0.003;
const MAX_FREE_VOICES = 32;
// Leave normal levels linear. Protect the output when many free tails overlap.
const limiterCurve = Float32Array.from({ length: 4097 }, (_, i) => {
  const v = i / 2048 - 1;
  return Math.abs(v) <= .9 ? v : Math.sign(v) * (.9 + .1 * Math.tanh((Math.abs(v) - .9) * 10));
});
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
  const background = song.backgroundChunks ?? [{ frame: 0, file: song.background, start: 0, length: song.duration, gain: 1 }];
  if (mode === 'auto') return [...background, ...song.notes.map(note => keyEvent(note, note.playback))];
  return mode === 'manual' ? [...background, ...manual] : background;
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

// Manual hits already carry a fade at their chart time. Only attenuate
// the difference when they move into a quieter part of the song.
export function voiceGain(game, frame, bakedFrame) {
  function level(position) {
    const left = position + game.origin - game.start;
    const right = game.end - 1 - position - game.origin;
    if (left < 0 || right < 0) return 0;
    if (left >= game.fadeIn && right >= game.fadeOut) return 1;
    const x = left < game.fadeIn ? left / Math.max(1, game.fadeIn - 1) : right / Math.max(1, game.fadeOut - 1);
    return game.curve === 1 ? x*x*(3-2*x) : game.curve === 2 ? x*x : x;
  }
  const wanted = level(frame), baked = bakedFrame == null ? 1 : level(bakedFrame);
  return wanted >= baked ? 1 : wanted / baked;
}

function schedule(context, output, buffers, rate, event, clip, when, nodes) {
  const node = context.createBufferSource();
  node.buffer = buffers.get(event.file);
  if (event.gain === 1 && !event.envelope) node.connect(output);
  else {
    const gain = context.createGain();
    gain.gain.value = event.gain;
    if (event.envelope) {
      const steps = Math.min(256, clip.length);
      const levels = Float32Array.from({ length: steps }, (_, i) => {
        const frame = clip.frame + Math.round((clip.length - 1) * i / Math.max(1, steps - 1));
        return event.gain * voiceGain(event.envelope, frame, event.initial ? null : event.baked + frame - event.frame);
      });
      if (steps === 1) gain.gain.value = levels[0];
      else gain.gain.setValueCurveAtTime(levels, when, (clip.length - 1) / rate);
    }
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
    this.chunkUnderruns = 0;
    this.peakChunkBytes = 0;
    this.chunkNodes = new Map();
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

  async readBackground(event, token) {
    const context = this.context;
    const channels = await this.song.readChunk(event.file);
    if (token !== this.generation) return;
    const buffer = context.createBuffer(this.song.channels, event.length, this.song.rate);
    channels.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
    return buffer;
  }

  reserveBackground(event, buffer) {
    const clip = segment(event, this.offset, this.song.duration);
    if (!clip) return;
    this.buffers.set(event.file, buffer);
    this.reserve(event, clip);
    this.buffers.delete(event.file);
    const node = [...this.nodes.keys()].at(-1);
    this.chunkNodes.set(node, event.length * this.song.channels * 4);
    this.peakChunkBytes = Math.max(this.peakChunkBytes, [...this.chunkNodes.values()].reduce((sum, bytes) => sum + bytes, 0));
    const ended = node.onended;
    node.onended = () => { this.chunkNodes.delete(node); ended?.(); };
  }

  pumpBackground() {
    const event = this.song.backgroundChunks?.[this.chunkCursor];
    if (!event) return;
    const when = this.anchor + (event.frame - this.offset) / this.song.rate;
    if (this.context.currentTime >= when) {
      this.chunkUnderruns++;
      this.pause('interrupted', 'background-buffer-underrun');
    } else if (when - this.context.currentTime <= 4 && !this.chunkTask) {
      const token = this.generation;
      this.chunkTask = this.readBackground(event, token).then(buffer => {
        if (!buffer) return;
        if (this.context.currentTime >= when) {
          this.chunkUnderruns++;
          this.pause('interrupted', 'background-buffer-underrun');
          return;
        }
        this.reserveBackground(event, buffer);
        this.chunkCursor++;
      }).catch(() => {
        if (token === this.generation) this.pause('interrupted', 'background-read-error');
      }).finally(() => { if (token === this.generation) this.chunkTask = null; });
    }
  }

  pump(initial = false) {
    if (this.context.state !== 'running' || !this.master) return;
    this.pumpBackground();
    if (!this.master || this.mode !== 'auto') return;
    const relative = this.context.currentTime - this.anchor;
    const rate = this.song.rate;
    const horizon = this.offset + Math.floor((relative + LOOKAHEAD_SECONDS) * rate);
    const safe = initial ? this.offset : this.offset + Math.max(0, Math.ceil((relative + KEY_LEAD_SECONDS) * rate));
    while (this.cursor < this.auto.length && this.auto[this.cursor].frame <= horizon) {
      const event = this.auto[this.cursor++];
      const intended = Math.max(event.frame, this.offset);
      if (event.frame + event.length <= this.offset) continue;
      if (safe > intended) this.late++;
      const clip = segment(event, safe, this.song.duration);
      if (clip) this.reserve(event, clip);
    }
  }

  async play(mode, freeKeys = false) {
    if (this.state === 'playing' || this.state === 'starting') return;
    const prior = this.state;
    const token = ++this.generation;
    this.setState('starting');
    try {
      if (this.context.state !== 'running') await resumeAudio(this.context);
      if (this.generation !== token) return;
      if (this.context.state !== 'running') { this.setState('interrupted'); return; }
      this.mode = mode;
      const chunks = this.song.backgroundChunks;
      let initial = [];
      if (chunks) {
        const first = lowerBound(chunks, this.offset + 1, event => event.frame + event.length);
        initial = chunks.slice(first, first + 2);
        this.chunkCursor = first + initial.length;
        const buffers = [];
        for (const event of initial) {
          buffers.push(await this.readBackground(event, token));
          if (this.generation !== token) return;
        }
        initial = initial.map((event, index) => [event, buffers[index]]);
      }
      if (this.context.state !== 'running') { this.setState('interrupted'); return; }
      this.master = this.context.createGain();
      this.master.gain.value = this.volume;
      this.freeKeys = mode === 'manual' && freeKeys;
      if (this.freeKeys && this.context.createWaveShaper) {
        this.limiter = this.context.createWaveShaper();
        this.limiter.curve = limiterCurve;
        this.master.connect(this.limiter);
        this.limiter.connect(this.context.destination);
      } else this.master.connect(this.context.destination);
      const rate = this.context.sampleRate;
      this.anchor = Math.ceil((this.context.currentTime + LEAD_SECONDS) * rate) / rate;
      for (const [event, buffer] of initial) this.reserveBackground(event, buffer);
      const startingEvents = chunks ? (mode === 'manual' ? this.manual : []) : plannedEvents(this.song, mode === 'auto' ? 'background' : mode, this.manual);
      for (const event of startingEvents) {
        const clip = segment(event, this.offset, this.song.duration);
        if (clip) this.reserve(event, clip);
      }
      if (mode === 'auto') {
        this.cursor = lowerBound(this.auto, this.offset - this.autoTail, event => event.frame);
        this.pump(true);
      }
      if (chunks || mode === 'auto') this.scheduleTimer = setInterval(() => this.pump(), 25);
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

  hit(notes, free = false) {
    if (!this.started || this.mode !== 'manual' || (free && !this.freeKeys) || !notes.length) return [];
    const now = this.context.currentTime;
    const rate = this.song.rate;
    const requested = this.offset + Math.max(0, Math.ceil((now + KEY_LEAD_SECONDS - this.anchor) * rate));
    const when = this.anchor + (requested - this.offset) / rate;
    // Resume only needs live or pending voices. Keep full history in the take.
    this.manual = this.manual.filter(e => e.frame + e.length > this.frame);
    const total = free ? notes.length + this.manual.filter(e => e.free && e.frame + e.length > requested).length : 0;
    if (total > MAX_FREE_VOICES) return [];
    const scale = free ? .70 / Math.sqrt(total) : 1;
    const events = [];
    for (const note of notes) {
      const event = keyEvent(note, requested);
      if (this.song.gameLength) {
        event.envelope = this.song.gameLength;
        event.initial = note.initial;
        event.baked = note.playback;
      }
      if (free) { event.free = true; event.gain *= scale; }
      const clip = segment(event, requested, this.song.duration);
      if (clip) {
        this.reserve(event, clip);
        this.manual.push(event);
        events.push({ noteId: note.id, ...(free ? { keySoundId: note.key.id, gain: scale } : {}), scheduledFrame: requested, scheduledContextTime: when, schedulingLeadMs: (when - now) * 1000 });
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
    this.chunkNodes.clear();
    this.chunkTask = null;
    this.limiter?.disconnect();
    this.limiter = null;
    this.master?.disconnect();
    this.master = null;
  }

  reset() {
    ++this.generation;
    this.clear();
    this.manual = [];
    this.scheduled = this.late = this.peakNodes = 0;
    this.chunkUnderruns = this.peakChunkBytes = 0;
    this.offset = 0;
    this.setState('ready');
  }

  seek(frame) {
    this.reset();
    this.offset = Math.min(this.song.duration - 1, Math.max(0, frame));
    this.setState('paused', 'seek');
  }

  finish() {
    ++this.generation;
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
