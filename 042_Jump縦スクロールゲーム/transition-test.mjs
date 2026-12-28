import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [],
    samples = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Math.random = () => 2 / 4294967296;
    const frames = requestAnimationFrame.bind(window),
      timers = new Set();
    const start = setTimeout.bind(window),
      stop = clearTimeout.bind(window);
    const oscillator = AudioContext.prototype.createOscillator;
    let pending = 0,
      peak = 0,
      voices = 0;
    window.requestAnimationFrame = (fn) => {
      peak = Math.max(peak, ++pending);
      return frames((t) => {
        pending--;
        fn(t);
      });
    };
    window.setTimeout = (fn, delay, ...args) => {
      const key = start(() => {
        timers.delete(key);
        fn(...args);
      }, delay);
      timers.add(key);
      return key;
    };
    window.clearTimeout = (key) => {
      timers.delete(key);
      stop(key);
    };
    AudioContext.prototype.createOscillator = function () {
      const node = oscillator.call(this);
      voices++;
      node.addEventListener("ended", () => voices--, { once: true });
      return node;
    };
    window.readCounters = () => ({
      pending,
      peak,
      voices,
      timers: timers.size,
    });
  });
  const client = await page.context().newCDPSession(page);
  const click = (id) => page.click("#" + id, { timeout: 5000 });
  const sample = async (cycles) => {
    await page.waitForTimeout(1600);
    await client.send("HeapProfiler.collectGarbage");
    const counters = await page.evaluate(() => window.readCounters());
    const dom = await client.send("Memory.getDOMCounters");
    const heap = (await client.send("Runtime.getHeapUsage")).usedSize;
    samples.push({ cycles, heap, ...dom, ...counters });
    console.log(samples.at(-1));
  };
  await page.goto(pathToFileURL("index.html").href);
  await click("play");
  await page.keyboard.down("ArrowRight");
  await page.waitForSelector("#again", { timeout: 15000 });
  await page.keyboard.up("ArrowRight");
  await page.locator("[data-clip]").first().click({ timeout: 5000 });
  await page.waitForSelector("#again", { timeout: 15000 });
  await click("visit");
  await click("vExit");
  await sample(0);
  for (let i = 1; i <= 30; i++) {
    for (const name of ["village", "vPlay", "pause", "exit"]) await click(name);
    if ([1, 10, 20, 30].includes(i)) await sample(i);
  }
  await writeFile(
    "transition-study.json",
    JSON.stringify({ version: browser.version(), samples, errors }, null, 2) +
      "\n",
  );
  assert.deepEqual(errors, []);
  for (const row of samples) {
    assert.equal(row.peak, 1);
    assert.equal(row.pending, 1);
    assert.equal(row.timers, 0);
    assert.equal(row.voices, 0);
  }
} finally {
  await browser.close();
}
