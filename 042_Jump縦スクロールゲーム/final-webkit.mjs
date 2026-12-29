import { webkit } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const base = ".tmp-v060/";
mkdirSync(base + "dist", { recursive: true });
for (const f of ["index.html", "style.css", "dist/game.js"])
  writeFileSync(base + f, execFileSync("git", ["show", "74c11a0:./" + f]));
const b = await webkit.launch();
const runs = [],
  errors = [];
try {
  for (const [rev, id, mode] of [
    ["060", 0, "profile"],
    ["070", 0, "profile"],
    ["070", 14, "profile"],
    ["070", 14, "no-bg"],
    ["070", 14, "no-ui"],
    ["070", 14, "auto"],
    ["070", 19, "auto"],
    ["070", 14, "profile"],
    ["070", 10, "profile"],
    ["060", 10, "profile"],
  ]) {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL((rev === "060" ? base : "") + "index.html").href,
    );
    await p.click(mode === "auto" ? "#settings" : "#lab");
    await p.selectOption("#quality", "1", { force: true });
    if (mode === "auto") {
      await p.click("#done");
      await p.click("#spectate");
      await p.selectOption("#origin", { index: id });
      await p.click("#goAuto");
    } else {
      await p.click("#cpu");
      await p.evaluate(
        ({ id, mode }) => {
          const z = document.querySelector("#zone");
          z.value = String(id + 1);
          z.onchange();
          document.querySelector("#travel").click();
          perfTest(mode);
        },
        { id, mode },
      );
    }
    await p.waitForTimeout(900);
    const r = await p.evaluate(async () => {
      const gaps = [],
        start = performance.now();
      let t = start;
      while (t - start < 5000) {
        await new Promise((done) => requestAnimationFrame(done));
        const now = performance.now();
        gaps.push(now - t);
        t = now;
      }
      return {
        fps: (gaps.length * 1000) / (t - start),
        p95: gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.95)],
        height: document.querySelector("#score").textContent,
      };
    });
    runs.push({ rev, id, mode, ...r });
    console.log(rev, id, mode, r.fps);
    await p.close();
  }
  writeFileSync(
    "final-media/webkit-study.json",
    JSON.stringify({ version: b.version(), runs, errors }, null, 2),
  );
} finally {
  await b.close();
}
