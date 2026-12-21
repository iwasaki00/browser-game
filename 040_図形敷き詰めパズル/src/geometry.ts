// Signed offsets fit in half a row even on a straight 20 × 8 chain.
export type Cells = number[];
export const S = 1024,
  y = (p: number) => Math.round(p / S),
  x = (p: number) => p - S * y(p);
export const dirs = [1, -1, S, -S];
export const sort = (a: Cells) => a.sort((i, j) => i - j);
export function norm(a: Cells) {
  const min = Math.min(...a.map(x)) + S * Math.min(...a.map(y));
  return sort(a.map((p) => p - min));
}
export const rotate = (a: Cells) => norm(a.map((p) => S * x(p) - y(p)));
export const flip = (a: Cells, vertical = false) =>
  norm(a.map((p) => (vertical ? x(p) - S * y(p) : S * y(p) - x(p))));
export function variants(a: Cells, r = true, f = true) {
  const seen = new Map<string, Cells>();
  for (let b of f ? [norm(a), flip(a)] : [norm(a)]) {
    for (let i = 0; i < (r ? 4 : 1); i++) {
      seen.set(b.join(), b);
      b = rotate(b);
    }
  }
  return [...seen.values()];
}
export const key = (a: Cells) =>
  variants(a)
    .map((b) => b.join())
    .sort()[0];
export function flood(left: Set<number>, p: number) {
  const stack = [p];
  left.delete(p);
  while (stack.length) {
    const q = stack.pop()!;
    for (const d of dirs) if (left.delete(q + d)) stack.push(q + d);
  }
}
export function valid(a: Cells, n: number) {
  const left = new Set(a);
  if (!n || a.length !== n || left.size !== n || !a.every(Number.isSafeInteger))
    return false;
  flood(left, a[0]);
  return !left.size;
}
export const initial = [1, 2, S, S + 1, S + 2, S + 3];
export function enumerate() {
  const lib: Cells[][] = [[], [[0]]];
  for (let n = 2; n <= 8; n++) {
    const keys = new Set<string>();
    for (const a of lib[n - 1])
      for (const p of a)
        for (const d of dirs)
          if (!a.includes(p + d)) keys.add(key([...a, p + d]));
    lib.push([...keys].sort().map((k) => k.split(",").map(Number)));
  }
  lib[6][lib[6].findIndex((a) => key(a) === key(initial))] = initial;
  return lib;
}
export function holes(a: Cells, w: number, h: number) {
  const empty = new Set<number>();
  for (let j = -1; j <= h; j++)
    for (let i = -1; i <= w; i++) empty.add(j * S + i);
  for (const p of a) empty.delete(p);
  flood(empty, -S - 1);
  let count = 0;
  while (empty.size) {
    flood(empty, empty.values().next().value!);
    count++;
  }
  return count;
}
export function metrics(a: Cells) {
  const w = Math.max(...a.map(x)) + 1,
    h = Math.max(...a.map(y)) + 1;
  const set = new Set(a),
    degree = a.map((p) => dirs.filter((d) => set.has(p + d)).length);
  return {
    w,
    h,
    area: w * h,
    density: a.length / (w * h),
    ratio: w / h,
    holes: holes(a, w, h),
    perimeter: degree.reduce((s, d) => s + 4 - d, 0),
    tips: degree.filter((d) => d === 1).length,
    connected: valid(a, a.length),
  };
}

// Permanent IDs 1–531 precede the domino.
export function indexedShapes(lib = enumerate()) {
  return [...lib.slice(3).flat(), ...lib[2]];
}
