export const MAX_SECONDS = 180;
export const MAX_NOTES = 300;
export const LANES = ['1', '2', '3', '4', '5', 'S'];

export function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

export function alignSource(original, source, offsetMs) {
  const { sampleRate, channels } = original;
  if (sampleRate !== source.sampleRate) throw new Error('デコード後のサンプルレートが一致しません。');
  const offset = Math.round(offsetMs * sampleRate / 1000);
  const result = channels.map(channel => new Float32Array(channel.length));
  const start = Math.max(0, offset);
  const end = Math.min(channels[0].length, offset + source.channels[0].length);
  for (let c = 0; c < result.length && start < end; c++) {
    const input = source.channels[c] ?? source.channels[0];
    if (result.length === 1 && source.channels.length === 2) {
      for (let i = start; i < end; i++) result[c][i] = (input[i - offset] + source.channels[1][i - offset]) / 2;
    } else {
      result[c].set(input.subarray(start - offset, end - offset), start);
    }
  }
  return { channels: result, offset, overlapFrames: Math.max(0, end - start) };
}

export function firstSignal(channels, threshold = 0.001) {
  let first = channels[0].length;
  for (const channel of channels) {
    for (let i = 0; i < first; i++) {
      if (Math.abs(channel[i]) >= threshold) {
        first = i;
        break;
      }
    }
  }
  return first === channels[0].length ? null : first;
}

function fadeWeight(index, length, fadeIn, fadeOut) {
  const rise = fadeIn ? index / fadeIn : 1;
  const fall = fadeOut ? (length - 1 - index) / fadeOut : 1;
  return clamp(Math.min(rise, fall), 0, 1);
}

export function buildMix(original, source, notes, options) {
  const { sampleRate, channels } = original;
  const length = channels[0].length;
  const frames = seconds => Math.round(seconds * sampleRate);
  const weightSum = new Float32Array(length);
  const coverage = new Float32Array(length);
  const fadeIn = frames(options.fadeIn);
  const fadeOut = frames(options.fadeOut);
  const clips = notes.map(note => {
    const cutStart = clamp(frames(note.time), 0, length - 1);
    const size = Math.min(Math.max(1, frames(note.length ?? options.noteLength)), length - cutStart);
    const start = cutStart + frames(options.timing);
    for (let i = 0; i < size; i++) {
      const weight = fadeWeight(i, size, fadeIn, fadeOut);
      const frame = cutStart + i;
      weightSum[frame] += weight;
      coverage[frame] = Math.max(coverage[frame], weight);
    }
    return { id: note.id, lane: note.lane, cutStart, start, size };
  });

  const background = channels.map((channel, c) => {
    const out = channel.slice();
    for (let i = 0; i < length; i++) out[i] -= source[c][i] * coverage[i] * options.removal;
    return out;
  });
  let edgePeak = 0;
  for (const clip of clips) {
    clip.channels = source.map(channel => {
      const samples = new Float32Array(clip.size);
      for (let i = 0; i < clip.size; i++) {
        const frame = clip.cutStart + i;
        if (weightSum[frame] === 0) continue;
        const weight = fadeWeight(i, clip.size, fadeIn, fadeOut);
        samples[i] = channel[frame] * coverage[frame] * (weight / weightSum[frame]) * options.removal;
      }
      edgePeak = Math.max(edgePeak, Math.abs(samples[0]), Math.abs(samples.at(-1)));
      return samples;
    });
  }
  return { sampleRate, length, channels, background, clips, edgePeak, ...options };
}

export function clipSpan(start, length, from, to) {
  const first = Math.max(start, from);
  const last = Math.min(start + length, to);
  return first < last ? { first, offset: first - start, length: last - first } : null;
}

export function renderSamples(mix, mode, from, to) {
  const source = mode === 'original' ? mix.channels : mix.background;
  const baseGain = (mode === 'original' ? 1 : mix.backgroundGain) * mix.masterGain;
  return source.map((channel, c) => {
    const buffer = new Float64Array(to - from);
    for (let i = from; i < to; i++) buffer[i - from] = channel[i] * baseGain;
    if (mode !== 'auto') return buffer;
    for (const clip of mix.clips) {
      const span = clipSpan(clip.start, clip.size, from, to);
      if (!span) continue;
      for (let i = 0; i < span.length; i++) {
        buffer[span.first - from + i] += clip.channels[c][span.offset + i] * mix.masterGain;
      }
    }
    return buffer;
  });
}

export function measure(channels, reference = channels) {
  let peak = 0;
  let errorPeak = 0;
  let squaredError = 0;
  let squaredReference = 0;
  let clipped = 0;
  let count = 0;
  for (let c = 0; c < channels.length; c++) {
    const input = channels[c];
    const target = reference[c];
    for (let i = 0; i < input.length; i++) {
      const magnitude = Math.abs(input[i]);
      const error = input[i] - target[i];
      peak = Math.max(peak, magnitude);
      errorPeak = Math.max(errorPeak, Math.abs(error));
      squaredError += error * error;
      squaredReference += target[i] * target[i];
      if (magnitude > 1) clipped++;
      count++;
    }
  }
  const rmsError = Math.sqrt(squaredError / Math.max(1, count));
  const snr = squaredError === 0 ? '∞' : squaredReference === 0 ? '−∞' : 10 * Math.log10(squaredReference / squaredError);
  return { peak, errorPeak, rmsError, snr, clipped, count };
}
