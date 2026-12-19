import assert from "node:assert/strict";
import fs from "node:fs";
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import { daily } from "./src/progress.ts";
const root = "results/v091/regression/",
  dir = root + "screenshots/";
fs.mkdirSync(dir, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port: 4212 } }),
  url = server.resolvedUrls.local[0],
  logs = [];
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      for (const w of [390, 1280, 320, 375, 430]) {
        const mobile = w < 600,
          viewport = {
            width: w,
            height: w === 320 ? 660 : w === 1280 ? 920 : 844,
          };
        const p = await browser.newPage({
          viewport,
          isMobile: mobile,
          hasTouch: mobile,
        });
        const errors = [];
        p.on("pageerror", (e) => {
          console.log(e.message);
          errors.push(e.message);
        });
        p.setDefaultTimeout(15000);
        const shot = engine === chromium && [390, 1280].includes(w);
        const click = (id) => p.locator("#" + id).click(),
          wait = (id) => p.waitForSelector("#" + id);
        const state = () =>
          p.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
        const fit = async () =>
          assert(
            await p.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
          );
        const snap = async (name) => {
          await fit();
          if (shot) {
            await p.evaluate(() => scrollTo(0, 0));
            if (process.env.FULL_SHOTS)
              await p.screenshot({
                path: dir + w + "-" + name + ".png",
                fullPage: true,
                animations: "disabled",
              });
          }
        };
        const tile = (q) => p.locator('.board [data-q="' + q + '"]');
        const tap = (q) => (mobile ? tile(q).tap() : tile(q).click());
        const select = (id, index) => p.selectOption("#" + id, { index });
        await p.addInitScript(() => {
          window.sounds = 0;
          if (window.OscillatorNode) {
            const old = OscillatorNode.prototype.start;
            OscillatorNode.prototype.start = function (...args) {
              window.sounds++;
              return old.apply(this, args);
            };
          }
        });
        await p.goto(url);
        await wait("start");
        await snap("home");
        await click("settings");
        await snap("settings");
        await click("cat2");
        assert(await p.isChecked("#mute"));
        await click("listen");
        assert.equal(await p.evaluate(() => window.sounds), 0);
        await click("mute");
        await click("listen");
        const audio = await p.evaluate(() => !!window.AudioContext);
        assert.equal(await p.evaluate(() => window.sounds > 0), audio);
        assert.equal(await p.isChecked("#mute"), false);
        await click("mute");
        await click("home");
        await click("start");
        await wait("hint");
        await snap("beginner");
        await snap("modeA");
        const { a } = await state();
        await click("modeMenu");
        await click("mode1");
        await tap(0);
        await snap("modeB");
        assert(await p.isDisabled("#confirm"));
        await tap(1);
        await tap(1024);
        await click("confirm");
        for (let t = 0; t < 4; t++) {
          await click("options");
          await select("liveTheme", t);
          await click("closeOptions");
          assert.equal((await state()).parts.length, 1);
          await snap("theme" + t);
        }
        await p.setViewportSize({ width: 844, height: 390 });
        await fit();
        await p.setViewportSize(viewport);
        assert.equal((await state()).parts.length, 1);
        await click("options");
        await select("liveTheme", 0);
        await click("closeOptions");
        await click("undo");
        await click("hint");
        await wait("more");
        await snap("hint1");
        await click("more");
        await snap("hint2");
        await click("more");
        await snap("hint3");
        await click("dismiss");
        await click("modeMenu");
        await click("mode2");
        await snap("modeC");
        await click("modeMenu");
        await click("mode3");
        await click("pen1");
        await p.locator(".board").evaluate((b) => {
          const r = b.getBoundingClientRect(),
            u = r.width / 4;
          const ev = (kind, x) =>
            b.dispatchEvent(
              new PointerEvent(kind, {
                clientX: r.x + x * u,
                clientY: r.y + 0.5 * u,
                bubbles: true,
                pointerId: 1,
                isPrimary: true,
                button: 0,
              }),
            );
          const capture = b.setPointerCapture;
          b.setPointerCapture = () => {};
          ev("pointerdown", 1);
          ev("pointermove", 2);
          ev("pointermove", 1);
          ev("pointerup", 1);
          b.setPointerCapture = capture;
        });
        assert.equal(Object.keys((await state()).edges).length, 2);
        await snap("modeD");
        await click("undo");
        assert.equal(Object.keys((await state()).edges).length, 0);
        await click("modeMenu");
        await click("mode1");
        await click("zoom");
        await click("center");
        await tap(0);
        await tap(1);
        await tap(1024);
        await click("confirm");
        assert.equal((await state()).parts.length, 1);
        await click("zoom");
        for (const q of a.parts[1]) await tap(q);
        await click("confirm");
        await wait("saveArt");
        await click("skipFx");
        await snap("clear");
        await click("home");
        await click("gallery");
        await wait("art0");
        await click("art0");
        await snap("gallery");
        await select("previewTheme", 1);
        if (w === 390) {
          const [dl] = await Promise.all([
            p.waitForEvent("download"),
            click("png"),
          ]);
          const png = fs.readFileSync(await dl.path());
          assert.equal(png.readUInt32BE(16), 1440);
        }
        await click("home");
        await click("collectionLink");
        await wait("size3");
        await snap("collection");
        await click("home");
        await click("daily");
        await wait("dailyStart");
        await snap("daily");
        await click("dailyStart");
        await wait("hint");
        const d = await p.evaluate(() =>
          JSON.parse(localStorage.getItem("sb6-daily")),
        );
        assert.equal(d.a.number, daily(d.day).index + 1);
        await click("home");
        await click("daily");
        await wait("dailyStart");
        assert.equal(await p.textContent("#dailyStart"), "続きから");
        await click("home");
        await click("list");
        await wait("p0");
        await snap("list");
        await click("g2");
        await click("p0");
        await wait("hint");
        await snap("normal");
        await click("home");
        await click("school");
        await click("lesson0");
        await snap("tutorial");
        await click("choose");
        await click("backHome");
        if (w === 390) {
          await click("settings");
          const [backup] = await Promise.all([
            p.waitForEvent("download"),
            (async () => {
              await click("cat3");
              await click("export6");
            })(),
          ]);
          const other = await browser.newPage({ viewport });
          other.setDefaultTimeout(15000);
          await other.goto(url);
          await other.click("#settings");
          await other.click("#cat3");
          await other.setInputFiles("#restore6", await backup.path());
          await other.waitForFunction(() =>
            document.querySelector("#feedback6").textContent.includes("照合"),
          );
          await other.click("#home");
          await other.click("#gallery");
          await other.waitForSelector("#art0");
          await other.close();
        }
        if (shot) {
          await p.goto(url + "?lab");
          await wait("tab13");
          await p.waitForSelector("#play .grid");
          await snap("debug");
        }
        assert.deepEqual(errors, []);
        logs.push({
          engine: engine.name(),
          w,
          audio,
          heap: await p.evaluate(() => performance.memory?.usedJSHeapSize),
        });
        fs.writeFileSync(root + "screens.json", JSON.stringify(logs, null, 2));
        console.log(logs.at(-1));
        await p.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
