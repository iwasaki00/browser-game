import { independent } from "./src/asset.ts";
import { verify } from "./src/solver.ts";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { preview } from "vite";
import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4289 } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(20000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));

  const root = "results/v094/regression/",
    path = root + "soak.json";
  const prev =
    process.env.RESUME && fs.existsSync(path)
      ? JSON.parse(fs.readFileSync(path))
      : null;
  const keys = new Set(prev?.keys ?? []),
    samples = prev?.samples ?? [],
    start = Date.now(),
    clock = () => Date.now() - start + (prev?.ms ?? 0);
  const target = Number(process.env.BOARDS ?? 300);
  const milestones = prev?.milestones ?? [];
  let n = prev?.n ?? 0,
    hints = prev?.hints ?? 0,
    generated = prev?.generated ?? 0;
  function flush() {
    fs.writeFileSync(
      path,
      JSON.stringify({
        milestones,
        n,
        generated,
        hints,
        ms: clock(),
        distinct: keys.size,
        errors,
        samples,
        keys: [...keys],
      }),
    );
  }
  const cdp = await p.context().newCDPSession(p),
    bc = await browser.newBrowserCDPSession();
  await p.addInitScript(() => {
    const timers = new Set();
    for (const [set, clear] of [
      ["setInterval", "clearInterval"],
      ["setTimeout", "clearTimeout"],
    ]) {
      const create = window[set],
        remove = window[clear];
      window[set] = (f, t, ...args) => {
        const id = create(() => {
          if (set === "setTimeout") timers.delete(id);
          f(...args);
        }, t);
        timers.add(id);
        return id;
      };
      window[clear] = (id) => {
        timers.delete(id);
        remove(id);
      };
    }
    window.tally = () => timers.size;
    window.audio = 0;
    window.latencies = [];
    addEventListener("hintTiming", (e) =>
      window.latencies.push(e.detail.total),
    );
    if (window.AudioContext)
      window.AudioContext = class extends AudioContext {
        constructor(...args) {
          super(...args);
          window.audio++;
        }
      };
  });
  async function sample() {
    const processes = (await bc.send("SystemInfo.getProcessInfo")).processInfo;
    const proc = processes.find((a) => a.type === "browser");
    const [rss, familyRSS] = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "(Get-Process -Id " +
          Number(proc.id) +
          ").WorkingSet64; (Get-Process -ErrorAction SilentlyContinue -Id " +
          processes.map((p) => Number(p.id)).join(",") +
          " | Measure-Object WorkingSet64 -Sum).Sum",
      ],
      { windowsHide: true, encoding: "utf8" },
    )
      .trim()
      .split(/\s+/)
      .map(Number);
    const heapBefore = await p.evaluate(
      () => performance.memory.usedJSHeapSize,
    );
    const beforeGC = await cdp.send("Memory.getDOMCounters");
    await cdp.send("HeapProfiler.collectGarbage");
    const counters = await cdp.send("Memory.getDOMCounters");
    const data = await p.evaluate(async () => ({
      heap: performance.memory.usedJSHeapSize,
      latency: window.latencies.splice(0),
      dom: document.querySelectorAll("*").length,
      canvas: document.querySelectorAll("canvas").length,
      timers: window.tally(),
      audio: window.audio,
      idb: (await navigator.storage.estimate()).usageDetails?.indexedDB,
    }));
    samples.push({
      n,
      ms: clock(),
      rss,
      familyRSS,
      heapBefore,
      beforeGC,
      workers: p.workers().length,
      ...counters,
      ...data,
    });
    flush();
  }
  try {
    await p.goto(server.resolvedUrls.local[0]);
    await p.click("#settings");
    await p.click("#cat1");
    await p.selectOption("#motion", "0");
    await p.click("#home");
    await p.click("#infinite");
    await p.click("#g0");
    await p.locator("#hint").waitFor();

    await sample();
    for (let i = n; generated < target; i++) {
      const { a, s } = await p.evaluate(() =>
        JSON.parse(localStorage.getItem("sb4-current")),
      );
      assert.equal(independent(a), 1);
      assert(verify(a, a.parts));
      const digest = createHash("sha256")
        .update(a.key)
        .digest("hex")
        .slice(0, 24);
      assert(!keys.has(digest), "duplicate");
      if (i % 20 === 0) {
        for (const j of [0, 1, 2, 3]) {
          await p.click("#modeMenu");
          await p.click("#mode" + j);
        }
        await p.click("#options");
        await p.selectOption("#liveTheme", { index: (i / 20) % 4 });
        await p.click("#closeOptions");
        await p.click("#hint");
        await p.click("#dismiss");
        hints++;
      }
      await p.evaluate((parts) => {
        document.querySelector("#mode1").click();
        return new Promise((ok) =>
          queueMicrotask(async () => {
            for (const b of parts) {
              for (const q of b) {
                const tile = document.querySelector(
                  '.board [data-q="' + q + '"]',
                );
                const ev = {
                  pointerId: 1,
                  isPrimary: true,
                  button: 0,
                  bubbles: true,
                };
                const node = tile.parentElement;
                const before = node.setPointerCapture;
                node.setPointerCapture = () => {};
                tile.dispatchEvent(new PointerEvent("pointerdown", ev));
                tile.dispatchEvent(new PointerEvent("pointerup", ev));
                node.setPointerCapture = before;
              }
              document.querySelector("#confirm").click();
              await Promise.resolve();
            }
            ok();
          }),
        );
      }, a.parts);
      await p.locator("#skip").waitFor();
      assert.equal(await p.locator("#rating,#saveArt,#skipFx").count(),0);

      await p.getByText("作品を保存しました", { exact: true }).waitFor();
      keys.add(digest);
      n++;
      if (s.source === "A7") generated++;
      if (n % 25 === 0) flush();
      if (fs.existsSync(root + "pause.flag")) throw Error("manual pause");
      if (n % 100 === 0 || generated === target) {
        await sample();
        assert.equal(errors.length, 0);
        assert.equal(keys.size, n);
        assert(generated >= n * 0.95);
        console.log(n, clock());
        if ([100, 300, target].includes(n))
          fs.copyFileSync(path, root + "soak-" + n + ".json");
      }
      if (generated < target) {
        await p.click("#skip");
        await p.locator("#hint").waitFor();
      }
    }
    const duration = Number(process.env.MINUTES ?? 120) * 60000;
    while (clock() < duration) {
      if (fs.existsSync(root + "pause.flag")) throw Error("manual pause");
      await p.click("#home");
      await p.click("#gallery");
      await p.locator("#art0").waitFor();
      await p.click("#art0");
      if (samples.length % 5 === 0) {
        assert.equal(await p.locator("#png,#sheet").count(),0);
      }
      await p.click("#home");
      await p.click("#journey");
      await p.click("#stage0");
      await p.click("#hint");
      await p.click("#dismiss");
      hints++;
      await p.click("#home");
      await p.click("#resume");
      await p.locator("#hint").waitFor();
      await p.waitForTimeout(Math.min(3000, Math.max(0, duration - clock())));
      if (clock() - samples.at(-1).ms >= 30000) await sample();
      for (const m of [15, 30, 60, 120])
        if (clock() >= m * 60000 && !milestones.includes(m)) {
          await sample();
          assert.deepEqual(errors, []);
          milestones.push(m);
          flush();
          console.log("minute", m);
        }
    }
    await sample();
    assert.deepEqual(errors, []);
  } catch (e) {
    errors.push(String(e));
    throw e;
  } finally {
    flush();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
