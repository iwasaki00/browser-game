import { clamp } from '../audio/processing.js';

export class Waveform {
  constructor(canvas, scale, pickTime) {
    this.canvas = canvas;
    this.scale = scale;
    this.layers = document.createElement('canvas');
    this.frame = 0;
    new ResizeObserver(() => this.repaint()).observe(canvas);
    canvas.addEventListener('click', event => {
      if (!this.mix) return;
      const rect = canvas.getBoundingClientRect();
      const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      const frame = Math.min(this.to - 1, this.from + Math.floor(ratio * (this.to - this.from)));
      pickTime(frame / this.mix.sampleRate);
    });
    canvas.addEventListener('contextmenu', event => event.preventDefault());
  }

  setData(mix, aligned, from, to) {
    Object.assign(this, { mix, aligned, from, to, frame: from });
    this.repaint();
  }

  repaint() {
    const { canvas, layers, mix, aligned, from, to } = this;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    layers.width = canvas.width = width;
    layers.height = canvas.height = height;
    const ctx = layers.getContext('2d');
    this.scale.replaceChildren();
    if (!mix) return this.draw(this.frame);

    const styles = getComputedStyle(canvas);
    const tracks = [[mix.channels, '--original'], [aligned, '--stem'], [mix.background, '--background']];
    const band = height / tracks.length;
    tracks.forEach(([channels, color], index) => {
      const center = band * (index + 0.5);
      ctx.fillStyle = '#30404c';
      ctx.fillRect(0, center, width, ratio);
      ctx.fillStyle = styles.getPropertyValue(color).trim();
      for (let x = 0; x < width; x++) {
        const start = from + Math.floor((to - from) * x / width);
        const end = Math.max(start + 1, from + Math.floor((to - from) * (x + 1) / width));
        let min = 0;
        let max = 0;
        for (const channel of channels) {
          for (let frame = start; frame < end; frame++) {
            min = Math.min(min, channel[frame]);
            max = Math.max(max, channel[frame]);
          }
        }
        const amplitude = band * 0.46;
        const top = center - clamp(max, 0, 1) * amplitude;
        const bottom = center - clamp(min, -1, 0) * amplitude;
        ctx.fillRect(x, top, 1, Math.max(1, bottom - top));
      }
    });
    for (const clip of mix.clips) {
      if (clip.start < from || clip.start >= to) continue;
      const x = (clip.start - from) * width / (to - from);
      ctx.fillStyle = '#f2f5f475';
      ctx.fillRect(x, 0, ratio, height);
      ctx.font = `${11 * ratio}px system-ui`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(clip.lane, x + 2 * ratio, 12 * ratio);
    }
    for (const frame of [from, Math.floor((from + to) / 2), to]) {
      const label = document.createElement('span');
      label.textContent = `${(frame / mix.sampleRate).toFixed(3)} s`;
      this.scale.append(label);
    }
    this.draw(this.frame);
  }

  draw(frame) {
    this.frame = frame;
    const { canvas, layers, mix, from, to } = this;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(layers, 0, 0);
    if (!mix) return;
    const x = (frame - from) * canvas.width / (to - from);
    ctx.fillStyle = '#ffe97a';
    ctx.fillRect(Math.min(canvas.width - 2, x), 0, 2, canvas.height);
  }
}
