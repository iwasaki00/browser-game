import { target, targetDefaults } from "./adaptive.ts";
import { asset } from "./asset.ts";
self.onmessage = ({ data: { grade, last } }) => {
  const small = grade === "BEGINNER";
  const result = target(
    {
      ...targetDefaults,
      target: grade,
      few: small ? 2 : 5,
      many: small ? 4 : 7,
      high: grade === "NORMAL" ? 5 : 7,
      max: 3,
      config: {
        ...targetDefaults.config,
        width: 11,
        height: 13,
        budget: 1500,
        attempts: 32,
        seed: Math.floor(Math.random() * 1e9),
      },
    },
    [],
    {},
    new Set([last]),
  );
  const p = result.best?.p;
  self.postMessage(
    result.status === "TARGET_MATCH" && p
      ? asset(p, p.config.mode, p.config.seed)
      : null,
  );
};
