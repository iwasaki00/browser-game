import { clamp } from "./physics.ts";
import type { Config } from "./physics.ts";
export const modes = {
  keys: "キーボード",
  touch: "左右タッチ",
  drag: "ドラッグ",
  mouse: "マウス追従",
  tilt: "端末の傾き",
};
export type Mode = keyof typeof modes;
export class Controls {
  mode: Mode = matchMedia("(pointer:coarse)").matches ? "touch" : "keys";
  keys = new Set<string>();
  gamma = NaN;
  zero = 0;
  filtered = 0;
  reverse = false;
  status = "";
  last = 0;
  attempt = 0;
  point = NaN;
  offset = 0;
  pressed = false;
  constructor(el: HTMLElement) {
    window.addEventListener("keydown", (e) => {
      if (!e.repeat) this.keys.add(e.code);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("deviceorientation", (e) => {
      if (e.gamma == null || !Number.isFinite(e.gamma)) return;
      this.gamma = e.gamma;
      this.last = performance.now();
      if (this.mode === "tilt") this.status = "取得中";
    });
    const pos = (e: PointerEvent) =>
      (360 * (e.clientX - el.getBoundingClientRect().left)) / el.clientWidth;
    el.onpointerdown = (e) => {
      if (!e.isPrimary || e.target instanceof HTMLButtonElement) return;
      el.setPointerCapture(e.pointerId);
      this.pressed = true;
      this.point = pos(e);
      this.offset = this.point;
    };
    el.onpointermove = (e) => {
      if (e.isPrimary && (this.mode === "mouse" || this.pressed))
        this.point = pos(e);
    };
    el.onpointerup = el.onpointercancel = (e) => {
      if (e.isPrimary) this.pressed = false;
    };
  }
  clear() {
    this.keys.clear();
    this.pressed = false;
    this.point = NaN;
    this.filtered = 0;
  }
  fallback() {
    this.mode = "touch";
    this.status = "取得不可 → 左右タッチ";
    this.clear();
  }
  async choose(mode: Mode) {
    this.mode = mode;
    this.clear();
    this.status = "";
    const id = ++this.attempt;
    if (mode !== "tilt") return;
    try {
      if (!isSecureContext || !window.DeviceOrientationEvent)
        return this.fallback();
      const api = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<string>;
      };
      this.status = "許可待ち";
      if (
        api.requestPermission &&
        (await api.requestPermission()) !== "granted"
      ) {
        if (this.attempt === id) this.fallback();
        return;
      }
      if (id !== this.attempt) return;
      this.last = performance.now();
      this.status = "取得待ち";
    } catch {
      if (id === this.attempt) this.fallback();
    }
  }
  watch() {
    if (
      this.mode === "tilt" &&
      this.status !== "許可待ち" &&
      performance.now() - this.last > 2500
    )
      this.fallback();
  }
  read(x: number, c: Config) {
    const has = (a: string, b: string) =>
      Number(this.keys.has(a) || this.keys.has(b));
    if (this.mode === "keys")
      return has("KeyD", "ArrowRight") - has("KeyA", "ArrowLeft");
    if (this.mode === "tilt") {
      const d = this.gamma - this.zero || 0;
      const target = clamp(
        (Math.sign(d) * Math.max(0, Math.abs(d) - c.dead) * c.sensitivity) / 20,
      );
      this.filtered +=
        (target - this.filtered) * (1 - Math.exp(-c.smooth / 120));
      return this.reverse ? -this.filtered : this.filtered;
    }
    if (this.mode === "mouse") return clamp((this.point - x) / 35) || 0;
    if (!this.pressed) return 0;
    if (this.mode === "touch") return this.point < 180 ? -1 : 1;
    return clamp((this.point - this.offset) / 48);
  }
}
