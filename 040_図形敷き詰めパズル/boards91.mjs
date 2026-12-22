import fs from "node:fs";
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4297 } });
const root = "results/v095/";
const sizes = [
  [390, 844],
  [320, 568],
  [375, 667],
  [375, 812],
  [430, 932],
  [844, 390],
  [1280, 720],
  [1280, 900],
  [390, 650],
];
const output = [];
try {
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const p = await b.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      p.setDefaultTimeout(10000);
      await p.goto(server.resolvedUrls.local[0]);
      await p.click("#start");
      await p.locator("#hint").waitFor();
      await p.evaluate(async () => {
        window.bankForLayout = await (await fetch("./set.json")).json();
      });
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height });
        const rows = await p.evaluate(async () => {
          await new Promise((ok) =>
            requestAnimationFrame(() => requestAnimationFrame(ok)),
          );
          const surface = document.querySelector("#surface"),
            board = surface.querySelector(".board"),
            sample = document.querySelector("#sample .piece");
          const set = (node, cells) => {
            const x = (q) => q % 1024,
              y = (q) => Math.floor(q / 1024);
            const w = 1 + Math.max(...cells.map(x)),
              h = 1 + Math.max(...cells.map(y));
            node.style.setProperty("--w", w);
            node.style.setProperty("--h", h);
            node.replaceChildren(
              ...cells.map((q) => {
                const e = document.createElement("i");
                e.style.gridArea = y(q) + 1 + "/" + (x(q) + 1);
                return e;
              }),
            );
            return [w, h];
          };
          // Geometry only. Never submit the substituted DOM to play or save handlers.
          return window.bankForLayout.map(({ shape, cells, count }, i) => {
            const [w, h] = set(board, cells);
            set(sample, shape);
            document.getElementById("sizeTag").textContent =
              shape.length + "マス × " + count;
            document.getElementById("progress").textContent =
              cells.length + " / " + cells.length + "　100%";
            document.getElementById("regions").textContent =
              count + " / " + count + " 領域";
            const r = board.getBoundingClientRect(),
              t = surface.getBoundingClientRect(),
              s = sample.getBoundingClientRect(),
              a = document.getElementById("sample").getBoundingClientRect(),
              label = document
                .getElementById("sizeTag")
                .getBoundingClientRect(),
              progress = document
                .getElementById("progress")
                .getBoundingClientRect();
            return {
              id: i + 1,
              w,
              h,
              width: r.width,
              height: r.height,
              cell: r.width / w,
              delta: Math.abs(r.width / w - r.height / h),
              overflow: Math.max(
                0,
                t.left - r.left,
                t.top - r.top,
                r.bottom - t.bottom,
                r.right - t.right,
                document.documentElement.scrollWidth - innerWidth,
                document.documentElement.scrollHeight - innerHeight,
              ),
              sampleOverflow: Math.max(
                0,
                a.left - s.left,
                a.top - s.top,
                s.bottom - a.bottom,
                s.right - a.right,
                s.right - label.left,
                s.right - progress.left,
              ),
            };
          });
        });
        output.push({ engine: engine.name(), width, height, rows });
        console.log(
          engine.name(),
          width,
          height,
          rows.length,
          "max overflow",
          Math.max(...rows.map((r) => r.overflow)),
          "sample",
          Math.max(...rows.map((r) => r.sampleOverflow)),
          "min cell",
          Math.min(...rows.map((r) => r.cell)),
        );
      }
    } finally {
      await b.close();
    }
  }
} finally {
  server.httpServer.close();
  fs.writeFileSync(root + "boards.json", JSON.stringify(output));
}
assert.equal(output.flatMap((x) => x.rows).length, 2340);
assert(
  output.every((x) =>
    x.rows.every(
      (r) =>
        r.delta < 0.1 && r.cell > 0 && r.overflow <= 1 && r.sampleOverflow <= 1,
    ),
  ),
);
