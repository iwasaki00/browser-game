import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const b = await chromium.launch();
const results = [];
try {
  for (const change of [false, true]) {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
    const cd = await p.context().newCDPSession(p);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(pathToFileURL("index.html").href);
    await p.click("#lab");
    await p.selectOption("#quality", "1", { force: true });
    await p.click("#reset");
    await p.keyboard.press("Escape");
    const rows = [];
    for (let i = 0; i < 6; i++) {
      await p.evaluate(async (change) => {
        for (let j = 0; j < 48; j++) {
          const z = document.querySelector("#zone");
          z.value = String(1 + (change ? j % 12 : 0));
          document.querySelector("#transition").click();
          await new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          );
        }
      }, change);
      await cd.send("HeapProfiler.collectGarbage");
      const heap = await cd.send("Runtime.getHeapUsage");
      const dom = await cd.send("Memory.getDOMCounters");
      rows.push({
        n: (i + 1) * 48,
        height: await p.textContent("#score"),
        ...heap,
        ...dom,
      });
    }
    console.log(
      change,
      rows.map((a) => [a.height, a.usedSize, a.nodes]),
    );
    assert.deepEqual(errors, []);
    assert.equal(new Set(rows.map((a) => a.height)).size, 1);
    results.push({ change, rows, errors });
    await p.close();
  }
  writeFileSync(
    "adventure-media/memory.json",
    JSON.stringify(results, null, 2),
  );
} finally {
  await b.close();
}
