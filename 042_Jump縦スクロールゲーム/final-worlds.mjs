import { chromium, webkit } from "playwright";
import { pathToFileURL } from "node:url";
import { writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { Game } from "./src/stage.ts";
import { defaults, dt } from "./src/physics.ts";
import { startAt, worlds, zone } from "./src/world.ts";
const label = process.argv[2] || "final",
  out = "final-media/",
  first = Number(process.argv[3] || 12);
mkdirSync(out, { recursive: true });
const results = [],
  errors = [];
assert.equal(dt, 1 / 120);
for (let id = first; id < worlds.length; id++) {
  const m = worlds[id].m;
  assert.equal(zone(m), id);
  for (const seed of [42, 1, 77]) {
    const g = new Game({ ...defaults }, seed);
    startAt(g, zone(m - 42), m - 42, false);
    const seen = new Set();
    for (let i = 0; i < 3200 && !g.over; i++) {
      g.step(g.cpu(), true);
      seen.add(g.sky.id);
    }
    results.push({ seed, id, height: g.score, seen: [...seen], over: g.over });
  }
}
console.log(results.filter((a) => a.over || !a.seen.includes(a.id)));
const browser = await (label === "webkit" ? webkit : chromium).launch();
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await p.addInitScript(() => {
    const depths = new WeakMap();
    window.bad = 0;
    for (const [name, d] of [
      ["save", 1],
      ["restore", -1],
    ]) {
      const orig = CanvasRenderingContext2D.prototype[name];
      CanvasRenderingContext2D.prototype[name] = function () {
        const n = (depths.get(this) || 0) + d;
        depths.set(this, n);
        if (n < 0) bad++;
        return orig.call(this);
      };
    }
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        cb(t);
        if (depths.get(document.querySelector("canvas").getContext("2d")))
          bad++;
      });
  });
  await p.goto(pathToFileURL("index.html").href);
  await p.click("#lab");
  await p.selectOption("#quality", "1", { force: true });
  await p.click("#cpu");
  const labs = [];
  for (let id = first; id < worlds.length; id++) {
    await p.evaluate((id) => {
      const z = document.querySelector("#zone");
      z.value = String(id + 1);
      z.onchange();
      document.querySelector("#travel").click();
      window.perfTest("profile");
    }, id);
    await p.waitForTimeout(3300);
    const a = await p.evaluate(() => ({ bad, current: perfRead().current }));
    console.log(
      id,
      a.bad,
      a.current?.world,
      a.current?.fps,
      a.current?.p95,
      a.current?.tiles,
    );
    labs.push(a);
    await p
      .locator("canvas")
      .first()
      .screenshot({ path: out + label + id + ".png" });
  }
  writeFileSync(
    out + label + ".json",
    JSON.stringify({ results, labs, errors }, null, 2),
  );
  assert.deepEqual(errors, []);
  assert(
    labs.every(
      (a, i) =>
        !a.bad && a.current?.tiles <= 6 && a.current.world === i + first,
    ),
  );
  assert(results.every((x) => x.seen.includes(x.id)));
} finally {
  await browser.close();
}
