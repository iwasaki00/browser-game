import { catalog, target, targetDefaults } from "./adaptive.ts";
import { asset, playable } from "./asset.ts";
import type { Mode } from "./generator.ts";
import { key } from "./geometry.ts";
export type Order = {
  id: number;
  size: number;
  grade: string;
  count: number;
  r: boolean;
  f: boolean;
  mode?: Mode;
  attempts: number;
  budget: number;
};
export function forge(
  o: Order,
  seen: string[],
  seed = Math.floor(Math.random() * 1e9),
) {
  if (
    !catalog[o.id - 1] ||
    catalog[o.id - 1].length !== o.size ||
    !["BEGINNER", "EASY", "NORMAL"].includes(o.grade)
  )
    return null;
  const res = target(
    {
      ...targetDefaults,
      id: o.id,
      low: o.size,
      high: o.size,
      few: o.count,
      many: o.count,
      target: o.grade,
      fixedMode: o.mode,
      adaptive: false,
      config: {
        ...targetDefaults.config,
        r: o.r,
        f: o.f,
        width: 12,
        height: 15,
        seed,
        budget: o.budget,
        attempts: o.attempts,
      },
    },
    [],
    {},
    new Set(seen),
  );
  const p = res.best?.p;
  if (res.status !== "TARGET_MATCH" || !p) return null;
  const a = asset(p, p.config.mode, p.config.seed);
  if (
    !playable(a) ||
    a.grade !== o.grade ||
    key(a.shape) !== key(catalog[o.id - 1]) ||
    a.r !== o.r ||
    a.f !== o.f ||
    a.count !== o.count ||
    (o.mode && o.mode !== a.mode)
  )
    return null;
  a.sets = ["図形指定"];
  return a;
}
