import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const before = process.argv.includes("--before"),
  root = "results/v091/" + (before ? "before" : "after") + "/";
fs.mkdirSync(root, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port: 4291 } });
let rows = [];
try {
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      const p = await b.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: "reduce",
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(8500);
      p.on("dialog", (d) => d.accept());
      await p.goto(server.resolvedUrls.local[0]);
      const click = async (id) => p.locator("#" + id).click(),
        wait = (id) => p.locator("#" + id).waitFor({ state: "attached" });
      async function snap(name) {
        await p.waitForTimeout(65);
        for (const [width, height] of [
          [390, 844],
          [320, 568],
          [375, 667],
          [375, 812],
          [430, 932],
          [844, 390],
          [1280, 720],
          [1280, 900],
          [390, 650],
        ]) {
          await p.setViewportSize({ width, height });
          await p.waitForTimeout(45);
          const r = await p.evaluate(async () => {
            await new Promise((ok) =>
              requestAnimationFrame(() => requestAnimationFrame(ok)),
            );
            const doc = document.documentElement,
              rect = (e) => e.getBoundingClientRect(),
              sz = (q) => {
                let e = document.querySelector(q);
                return e
                  ? [rect(e).width, rect(e).height].map(Math.round)
                  : [0, 0];
              },
              id = (e) => e.id || e.textContent.trim().slice(0, 10);
            const active = document.querySelector("dialog[open]") || document;
            const buttons = [
              ...active.querySelectorAll("button,summary,select,a"),
            ].filter(
              (e) =>
                (!e.closest("details:not([open])") || e.matches("summary")) &&
                rect(e).height &&
                rect(e).width &&
                getComputedStyle(e).visibility === "visible",
            );
            let off = [],
              small = [],
              clip = [],
              overlap = [],
              min = 999;
            for (const e of buttons) {
              let r = rect(e),
                s = Math.min(r.width, r.height);
              min = Math.min(min, s);
              if (s < 43.9) small.push(id(e));
              if (
                r.left < -1 ||
                r.right > innerWidth + 1 ||
                r.top < -1 ||
                r.bottom > innerHeight + 1
              )
                off.push(id(e));
              if (
                e.scrollWidth > e.clientWidth + 2 ||
                e.scrollHeight > e.clientHeight + 2
              )
                clip.push(id(e));
              for (let j of buttons) {
                if (e === j) break;
                if (j.contains(e) || e.contains(j)) continue;
                let t = rect(j);
                if (
                  Math.min(t.bottom, r.bottom) - Math.max(t.top, r.top) > 2 &&
                  Math.min(t.right, r.right) - Math.max(t.left, r.left) > 2
                )
                  overlap.push([id(e), id(j)]);
              }
            }
            return {
              w: innerWidth,
              h: innerHeight,
              sw: doc.scrollWidth,
              sh: doc.scrollHeight,
              x: doc.scrollWidth - innerWidth,
              y: doc.scrollHeight - innerHeight,
              board: sz(".board"),
              head: sz("header,.mast")[1],
              foot: sz("#availability")[1],
              min,
              off,
              small,
              clip,
              overlap,
              internal: [...document.querySelectorAll("#app *")]
                .filter(
                  (e) =>
                    e.clientHeight &&
                    e.scrollHeight > e.clientHeight + 2 &&
                    /auto|scroll/.test(getComputedStyle(e).overflowY),
                )
                .map(id),
            };
          });
          rows.push({ engine: engine.name(), name, ...r });
          if (width === 390 && height === 844 && engine === chromium)
            await p.screenshot({ path: root + name + ".png", fullPage: true });
        }
        await p.setViewportSize({ width: 390, height: 844 });
        fs.writeFileSync(root + "metrics.json", JSON.stringify(rows));
        console.log(engine.name(), name, rows.at(-9).y);
      }
      await wait("start");
      if (engine === chromium)
        await p.getByText("オフライン利用可能", { exact: true }).waitFor();
      await snap("home");
      await click("start");
      await wait("hint");
      await snap("play");
      for (let i = 0; i < 4; i++) {
        if (!before) await click("modeMenu");
        await click("mode" + i);
        await snap("mode" + i);
      }
      if (!before) await click("modeMenu");
      await click("mode1");
      for (let i = 0; i < 4; i++) {
        if (!before) await click("options");
        await p.selectOption("#liveTheme", { index: i });
        if (!before) await click("closeOptions");
        await snap("theme" + i);
      }
      await click("hint");
      await wait("more");
      await snap("hint");
      await click("dismiss");
      for (const row of [
        [0, 1, 1024],
        [2, 1026, 1027],
      ]) {
        for (const q of row)
          await p.locator('.board [data-q="' + q + '"]').tap();
        await click("confirm");
      }
      await wait("saveArt");
      await snap("clear");
      if (!before) await click("rating");
      await snap("rating");
      if (!before) await click("closeRating");
      await click("home");
      for (const [id, marker] of Object.entries({
        list: "p0",
        infinite: "g0",
        favorites: "g0",
        journey: "stage0",
        recommend: "pick",
        challenge: "launch",
        dashboard: "badges",
        daily: "dailyStart",
        records: "analysis",
        school: "lesson0",
        gallery: "art0",
        collectionLink: "collection",
        settings: "errors",
      })) {
        await click(id);
        await wait(marker);
        await snap(id);
        if (id === "school") {
          await click("lesson0");
          await wait("choose");
          await snap("lesson");
          await click("choose");
          await click("backHome");
          continue;
        }
        if (id === "gallery") {
          await p.click("#sheet summary");
          await snap("sheet");
          if (!before) {
            await click("sheetOptions");
            await snap("sheetOptions");
            await click("sheetDone");
          }
          await p.click("#sheet summary");
        }
        if (id === "collectionLink") {
          await p.locator("#collection button").first().click();
          await wait("produce");
          await snap("forge");
        }
        if (id === "settings")
          for (let i = 0; i < 4; i++) {
            if (!before) await click("cat" + i);
            await snap("settings" + i);
          }
        await click("home");
      }
      assert.deepEqual(errors, []);
    } finally {
      await b.close();
    }
  }
} finally {
  server.httpServer.close();
}
