import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
const b = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const full=process.argv.includes("--final"),out=full?"final-media/":"adventure-media/";
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 980 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    const levels = new WeakMap();
    window.unbalanced = 0;
    window.total = 0;
    window.min = 0;
    for (const [name, d] of [
      ["save", 1],
      ["restore", -1],
    ]) {
      const f = CanvasRenderingContext2D.prototype[name];
      CanvasRenderingContext2D.prototype[name] = function () {
        const n = (levels.get(this) || 0) + d;
        levels.set(this, n);
        min = Math.min(n, min);
        total += d;
        return f.call(this);
      };
    }
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) =>
      raf((t) => {
        f(t);
        if (total !== 0) unbalanced++;
      });
  });
  await p.goto(pathToFileURL("index.html").href);
  await p.click("#lab");
  await p.click("#cpu");
  await p.selectOption("#quality", "1", { force: true });
  await p.click("#perf summary");
  const cd = await p.context().newCDPSession(p);
  const heap = async () => {
    await cd.send("HeapProfiler.collectGarbage");
    return cd.send("Runtime.getHeapUsage");
  };
  await p.evaluate(() => {
    const zone = document.querySelector("#zone");
    zone.value = "11";
    zone.onchange();
    document.querySelector("#travel").click();
  });
  await p.click("#capturePerf");
  await p.waitForTimeout(3700);
  await p.click("#capturePerf");
  await p.click("#playPerf");
  await p.waitForFunction(() => perfRead().status.length > 0);
  const tape = await p.evaluate(() => ({
    status: perfRead().status,
    count: perfRead().inputs,
  }));
  console.log(tape);
  assert.equal(tape.status, "再現一致");
  await p.evaluate(() => document.querySelector("#travel").click());
  await p.click("#measure");
  const memory = [];
  for (let i = 0; i < 3; i++) {
    await p.click("[data-tab='" + i + "']");
    await p.waitForTimeout(1350);
    await p.evaluate(() => {
      document.querySelector("aside").scrollTop =
        document.querySelector("#perf").offsetTop -
        document.querySelector("aside").offsetTop -
        16;
    });
    await p.locator("aside").screenshot({ path: out + "panel" + i + ".png" });
  }
  const before = await p.evaluate(() => JSON.stringify(localStorage));
  for (let i = 0; i < 5; i++) {
    await p.evaluate(async (size) => {
      for (let n = 0; n < size*2; n++) {
        const z = document.querySelector("#zone");
        z.value = String(1 + (n % size));
        document.querySelector("#transition").click();
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
      }
    },full?20:12);
    await p.waitForTimeout(1050);
    const row = await p.evaluate(() => ({
      bad: unbalanced,
      total,
      min,
      tiles: perfRead().current.tiles,
      bytes: perfRead().current.tileBytes,
      height: perfRead().height,
      held: perfRead().current.held,
    }));
    memory.push({ ...row, switches: (i + 1) * (full?40:24), memory: await heap() });
    assert.equal(row.bad, 0);
    assert.equal(row.min, 0);
    assert.equal(row.total, 0);
    assert(row.tiles <= 6);
  }
  const dl = p.waitForEvent("download");
  await p.click("#exportPerf");
  const { samples, spikes } = JSON.parse(
    readFileSync(await (await dl).path(), "utf8"),
  );
  assert.equal(await p.evaluate(() => JSON.stringify(localStorage)), before);
  assert.deepEqual(errors, []);
  writeFileSync(
    out + "lab.json",
    JSON.stringify({ tape, memory, samples, spikes, errors }, null, 2),
  );
  console.log(
    memory.map((a) => [
      a.switches,
      a.memory.usedSize,
      a.memory.backingStorageSize,
      a.held,
      a.tiles,
    ]),
    spikes.length,
  );
} finally {
  await b.close();
}
