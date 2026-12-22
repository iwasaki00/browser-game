import { target, targetDefaults } from "./adaptive.ts";
import { asset } from "./asset.ts";
import { generateDual } from "./dualPlay.ts";
self.onmessage = async ({
  data: { grade, last, seen = [], low = 2, high = 8, band, url },
}) => {
  if (band >= 10) {
    const data = await (await fetch(url)).json();
    self.postMessage(
      generateDual(
        data,
        band,
        grade,
        new Set([last, ...seen]),
        Math.floor(Math.random() * 1e9),
      ),
    );
    return;
  }
  const small = grade === "BEGINNER";
  const result = target(
    {
      ...targetDefaults,
      target: grade,
      few: small ? 2 : 5,
      many: small ? 4 : 7,
      low,
      high,
      max: 3,
      config: {
        ...targetDefaults.config,
        width: 11,
        height: 13,
        budget: 1500,
        attempts: 64,
        seed: Math.floor(Math.random() * 1e9),
      },
    },
    [],
    {},
    new Set([last, ...seen]),
  );
  const p = result.best?.p;
  self.postMessage(
    result.status === "TARGET_MATCH" && p
      ? asset(p, p.config.mode, p.config.seed)
      : null,
  );
};
