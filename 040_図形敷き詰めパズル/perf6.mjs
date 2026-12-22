import fs from "node:fs";
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import { solve } from "./src/solver.ts";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
const baseline = process.argv.includes("--baseline"),
  warm = process.argv.includes("--warm");
const frames = process.argv.includes("--frames");
const file = process.argv.includes("--quiet")
  ? "quiet"
  : frames
    ? "frames"
    : baseline
      ? "baseline"
      : warm
        ? "preloaded"
        : process.argv.includes("--repeat")
          ? "repeat"
          : "hints";
const server = await preview({
  build: {
    outDir: baseline ? path.join(os.tmpdir(), "sb040-v7-original-qa") : "dist",
  },
  preview: { host: "127.0.0.1", port: 4211 },
});
const set = JSON.parse(fs.readFileSync("public/set.json"));
const boards = set.map((a, i) => ({
  ...a,
  number: i + 1,
  rows: solve(a, { ms: 500, nodes: 100000 }).rows,
}));
const most = [...boards].sort((a, b) => b.rows.length - a.rows.length)[0],
  big = [...boards].sort((a, b) => b.cells.length - a.cells.length)[0];
const out = [];
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      page.setDefaultTimeout(6000);
      if (frames)
        await page.addInitScript(() => {
          const events = (window.activity = []);
          const point = (kind) => events.push({ kind, at: performance.now() });
          document.addEventListener("visibilitychange", () =>
            point(document.visibilityState),
          );
          const tx = IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction = function (...args) {
            const t = tx.apply(this, args);
            if (t.mode === "readwrite") {
              point("write");
              t.addEventListener("complete", () => point("saved"));
            }
            return t;
          };
          for (const type of ["resource", "longtask"])
            if (PerformanceObserver.supportedEntryTypes.includes(type))
              new PerformanceObserver((list) => {
                for (const e of list.getEntries())
                  events.push({
                    kind: type,
                    at: e.startTime,
                    duration: e.duration,
                    sw: e.workerStart,
                  });
              }).observe({ type });
        });
      await page.goto(server.resolvedUrls.local[0]);
      await page.click("#start");
      await page.waitForSelector("#hint");
      await page.click("#home");
      for (const [name, b] of [
        ["beginner", boards[0]],
        ["easy", boards[30]],
        ["normal", boards[80]],
        ["dense", most],
        ["large", big],
        ["middle", most],
        ["wrong", most],
        ["edge", most],
      ]) {
        const { rows, ...a } = b;
        const edge = a.parts[0].flatMap((p) =>
          [1, 1024]
            .filter((d) => a.parts[0].includes(p + d))
            .map((d) => [p, p + d]),
        )[0];
        const parts =
          name === "middle"
            ? a.parts.slice(0, Math.floor(a.count / 2))
            : name === "wrong"
              ? [
                  rows.find(
                    (r) => !a.parts.some((b) => String(r) === String(b)),
                  ),
                ]
              : [];
        const edges = name === "edge" ? { [edge.join()]: "JOIN" } : {};
        await page.evaluate(
          ({ a, parts, edges }) => {
            const s = JSON.parse(localStorage.getItem("sb4-current"));
            s.a = a;
            s.parts = parts;
            s.edges = edges;
            s.s.mode = Object.keys(edges).length ? "境界線" : "ドラッグ";
            localStorage.setItem("sb4-current", JSON.stringify(s));
          },
          { a, parts, edges },
        );
        await page.reload();
        await page.click("#resume");
        await page.waitForSelector("#hint");
        if (warm) await page.waitForTimeout(300);
        for (let i = 0; i < 10; i++) {
          const r = await page.evaluate(
            () =>
              new Promise((ok, no) => {
                const timer = setTimeout(
                  () => no(Error(document.querySelector("#guide").innerText)),
                  6000,
                );
                window.addEventListener(
                  "hintTiming",
                  (e) => {
                    clearTimeout(timer);
                    if (!window.activity) return ok(e.detail);
                    requestAnimationFrame(() =>
                      ok({
                        ...e.detail,
                        frame: performance.now(),
                        activity: window.activity.splice(0),
                        heap: performance.memory?.usedJSHeapSize,
                      }),
                    );
                  },
                  { once: true },
                );
                document.querySelector("#hint").click();
              }),
          );
          assert.equal(r.status, name === "wrong" ? "CONTRADICTION" : "MOVE");
          out.push({
            iteration: i,
            engine: engine.name(),
            name,
            id: a.number,
            cells: a.cells.length,
            rows: rows.length,
            ...r,
          });
        }
        await page.click("#home");
      }
      console.log(engine.name(), out.length);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
  fs.writeFileSync(
    "results/v095/regression/" + file + ".json",
    JSON.stringify(out, null, 2),
  );
}
