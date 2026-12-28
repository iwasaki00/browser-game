import { webkit } from "playwright";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
const b = await webkit.launch();
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [],
    runs = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(pathToFileURL("index.html").href);
  await p.click("#lab");
  await p.click("#cpu");
  await p.selectOption("#quality", "1", { force: true });
  for (const [id, mode] of [
    [0, "profile"],
    [10, "profile"],
    [10, "no-bg"],
    [10, "no-ui"],
    [10, "no-fx"],
    [10, "profile"],
  ]) {
    const row = await p.evaluate(
      async ([id, mode]) => {
        const z = document.querySelector("#zone");
        z.value = String(id + 1);
        z.onchange();
        document.querySelector("#travel").click();
        perfTest(mode);
        await new Promise((r) => setTimeout(r, 900));
        const start = performance.now(),
          intervals = [];
        let last = start;
        while (last - start < 6000) {
          await new Promise((r) => requestAnimationFrame(r));
          const now = performance.now();
          intervals.push(now - last);
          last = now;
        }
        intervals.sort((a, b) => a - b);
        return {
          id,
          mode,
          n: intervals.length,
          fps: (intervals.length * 1000) / (last - start),
          p95: intervals[Math.floor(intervals.length * 0.95)],
          sample: perfRead().current,
        };
      },
      [id, mode],
    );
    runs.push(row);
    console.log(id, mode, row.fps, row.p95);
  }
  writeFileSync(
    "adventure-media/webkit-study.json",
    JSON.stringify({ version: b.version(), runs, errors }, null, 2),
  );
} finally {
  await b.close();
}
