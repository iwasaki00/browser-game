import { chromium, webkit } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const server = createServer(async (req, res) => {
  const file = {
    "/": "index.html",
    "/style.css": "style.css",
    "/dist/game.js": "dist/game.js",
  }[req.url];
  if (!file) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader(
    "content-type",
    file.endsWith("js")
      ? "application/javascript"
      : file.endsWith("css")
        ? "text/css"
        : "text/html",
  );
  res.end(await readFile(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
try {
  for (const type of [chromium, webkit]) {
    const name = type.name();
    const browser = await type.launch(
      type === chromium ? { args: ["--enable-precise-memory-info"] } : {},
    );
    try {
      const p = await browser.newPage({
        viewport:
          type === webkit
            ? { width: 390, height: 844 }
            : { width: 1280, height: 900 },
      });
      p.setDefaultTimeout(9000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.addInitScript(() => {
        window.audioCount = 0;
        if (window.AudioContext) {
          const create = AudioContext.prototype.createOscillator;
          AudioContext.prototype.createOscillator = function () {
            window.audioCount++;
            return create.call(this);
          };
        }
      });
      const raf = await p.evaluate(async () => {
        const t = performance.now();
        let n = 0;
        while (performance.now() - t < 5000) {
          await new Promise(requestAnimationFrame);
          n++;
        }
        return [(n * 1000) / (performance.now() - t), devicePixelRatio];
      });
      console.log(name, "blank", raf);
      await p.goto("http://127.0.0.1:" + server.address().port);
      await p.click("#lab");
      await p.click("#action > summary");
      await p.click("#cpu");
      for (const high of [false, true]) {
        await p.selectOption("#preset", high ? "2" : "1");
        await p.evaluate(() => {
          document.querySelector("#bench").dataset.active = "1";
          for (const [key, n] of [
            ["threshold", 99999],
            ["duration", 90],
          ]) {
            const el = document.querySelector("[data-tune=" + key + "]");
            el.max = n;
            el.value = n;
            el.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
        await p.selectOption("#fevers", "6");
        await p.click(high ? "#ignite" : "#reset");
        await p.waitForTimeout(1800);
        await p.locator("#game").screenshot({
          path: ".tmp-action-" + name + (high ? "-fever" : "") + ".png",
        });
        const result = await p.evaluate(async () => {
          const sounds = window.audioCount,
            start = performance.now(),
            heap = () => performance.memory?.usedJSHeapSize,
            first = heap();
          let prev = start,
            rows = [];
          while (performance.now() - start < 45000) {
            await new Promise(requestAnimationFrame);
            const t = performance.now(),
              data = document
                .querySelector("#bench")
                .dataset.sample.split(",")
                .map(Number);
            rows.push([t - prev, ...data]);
            prev = t;
          }
          return {
            sounds: window.audioCount - sounds,
            seconds: (prev - start) / 1000,
            frames: rows.length,
            fps: (rows.length * 1000) / (prev - start),
            metrics: [0, 1, 2, 3, 7, 8, 9, 10].map((i) => {
              const v = rows.map((r) => r[i]).sort((a, b) => a - b);
              return [
                v.reduce((x, y) => x + y) / v.length,
                v[Math.floor(v.length * 0.95)],
                v.at(-1),
              ];
            }),
            heap: [first, heap()],
            last: rows.at(-1),
          };
        });
        console.log(name, high, JSON.stringify(result), errors);
        if (type === chromium) assert(result.sounds > 0);
        assert(
          result.last[4] > 39 &&
            result.last[6] > 0 &&
            result.last[5] === (high ? 6 : -1),
        );
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
