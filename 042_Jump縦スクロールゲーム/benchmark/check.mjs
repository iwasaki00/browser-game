import { chromium, webkit } from "playwright";
import { pathToFileURL } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const b = await engine.launch();
  try {
    const p = await b.newPage({
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
    });
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.setDefaultTimeout(9000);
    await p.addInitScript(() => {
      window.balance = 0;
      window.low = 0;
      window.endDepth = 0;
      for (const [name, n] of [
        ["save", 1],
        ["restore", -1],
      ]) {
        const f = CanvasRenderingContext2D.prototype[name];
        CanvasRenderingContext2D.prototype[name] = function () {
          if (this.canvas === document.querySelector("canvas")) {
            window.balance += n;
            window.low = Math.min(window.low, window.balance);
          }
          return f.call(this);
        };
      }
      const raf = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) =>
        raf((t) => {
          cb(t);
          window.endDepth = Math.max(window.endDepth, window.balance);
        });
    });
    await p.goto(pathToFileURL("index.html").href);
    const click = (id) => p.click("#" + id),
      wait = (n) => p.waitForTimeout(n),
      select = (id, n) => p.selectOption("#" + id, String(n), { force: true });
    await click("lab");
    await click("cpu");
    await click("reset");
    const prior = await p.evaluate(() => JSON.stringify(localStorage));
    await p.click("#perf summary");
    await select("quality", 1);
    await click("capturePerf");
    await wait(2600);
    await click("capturePerf");
    await click("playPerf");
    await p.waitForFunction(() => window.perfRead().status.length > 0);
    assert.equal(await p.evaluate(() => window.perfRead().status), "再現一致");
    await click("reset");
    await click("measure");
    for (let i = 0; i < 3; i++) {
      await p.locator('[data-tab="' + i + '"]').click();
      // Exercise the analyzer even on a machine that never misses a frame.
      if (i === 2 && engine === chromium)
        await p.evaluate(() => {
          const until = performance.now() + 48;
          while (performance.now() < until) {}
        });
      await wait(1200);
      console.log(
        engine.name(),
        (await p.textContent("#perfView")).slice(0, 75),
      );
      if (engine === chromium) {
        await p.evaluate(
          () =>
            (document.querySelector("aside").scrollTop =
              document.querySelector("#perf").offsetTop -
              document.querySelector("aside").offsetTop -
              16),
        );
        await p
          .locator("aside")
          .screenshot({ path: "benchmark/panel-" + i + ".png" });
      }
    }
    if (engine === chromium) {
      const dl = p.waitForEvent("download");
      await click("exportPerf");
      const log = JSON.parse(readFileSync(await (await dl).path(), "utf8"));
      assert(
        log.spikes.length > 0 &&
          log.spikes.length <= 60 &&
          log.samples.length &&
          log.tape.inputs.length,
      );
    }
    const trials = [];
    for (const key of ["stress", "fixed", "records", "no-log", "no-save"]) {
      await click("reset");
      await select("perfMode", key);
      await click("measure");
      await wait(key === "fixed" ? 7000 : 1700);
      const d = await p.evaluate(() => window.perfRead());
      trials.push(d);
      if (key === "stress") assert(d.stats.objects["足場"].peak >= 80);
      if (key === "fixed") assert(d.current.time < 6);
      await click("endMeasure");
    }
    for (const q of [0, 1, 2, 3]) {
      await select("quality", q);
      await click("reset");
      await wait(320);
    }
    assert.equal(await p.evaluate(() => JSON.stringify(localStorage)), prior);
    assert.deepEqual(
      await p.evaluate(() => [window.low, window.endDepth, window.balance]),
      [0, 0, 0],
    );
    await click("exit");
    assert.equal(await p.evaluate(() => typeof window.perfTest), "undefined");
    assert.deepEqual(errors, []);
    writeFileSync(
      "benchmark/check-" + engine.name() + ".json",
      JSON.stringify(trials, null, 2),
    );
    console.log(
      engine.name(),
      b.version(),
      "replay, stack, stress, fixed, mock storage, quality, exit OK",
    );
  } finally {
    await b.close();
  }
}
