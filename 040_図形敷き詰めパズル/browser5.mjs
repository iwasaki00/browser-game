import fs from "node:fs";
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4199 } });
const url = server.resolvedUrls.local[0];
const logs = [],
  lessons = JSON.parse(fs.readFileSync("public/lessons.json"));
const out = "results/v094/regression/legacy/";
fs.mkdirSync(out, { recursive: true });
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium
        ? { channel: "chrome", headless: true }
        : { headless: true },
    );
    try {
      for (const width of [390, 320, 375, 430, 1280]) {
        console.log(engine.name(), width);
        const mobile = width < 600,
          page = await browser.newPage({
            viewport: { width, height: width === 320 ? 670 : 844 },
            hasTouch: mobile,
            isMobile: mobile,
          });
        const errors = [];
        page.on("pageerror", (e) => {
          errors.push(e.message);
          console.log(e.message);
        });
        page.setDefaultTimeout(6500);
        const click = (id) => page.locator("#" + id).click();
        const wait = (id) => page.waitForSelector("#" + id);
        const tile = (q) => page.locator('.board i[data-q="' + q + '"]');
        const tap = (q) => (mobile ? tile(q).tap() : tile(q).click());
        async function line(q, r) {
          await page.locator(".board").scrollIntoViewIfNeeded();
          const a = await tile(q).boundingBox(),
            b = await tile(r).boundingBox();
          const x = (a.x + b.x + a.width) / 2,
            y = (a.y + b.y + a.height) / 2;
          if (mobile) await page.touchscreen.tap(x, y);
          else await page.mouse.click(x, y);
        }
        const state = () =>
          page.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
        const fit = async () =>
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
        const snap = async (name) => {
          if (width === 390 && engine === chromium) {
            await page.evaluate(() => scrollTo(0, 0));
            if (process.env.FULL_SHOTS)
              await page.screenshot({
                path: out + name + ".png",
                fullPage: true,
              });
          }
        };
        await page.goto(url);
        await wait("start");
        await fit();
        await click("start");
        await wait("progress");
        await fit();
        await snap("player");
        const times = [];
        for (let i = 0; i < 3; i++) {
          const t = await page.evaluate(() => {
            const t = performance.now();
            document.querySelector("#hint").click();
            return new Promise((ok, no) => {
              const timer = setTimeout(
                () => no(Error(document.querySelector("#guide").innerText)),
                5000,
              );
              const o = new MutationObserver(() => {
                if (document.querySelector("#more")) {
                  clearTimeout(timer);
                  o.disconnect();
                  ok(performance.now() - t);
                }
              });
              o.observe(document.querySelector("#guide"), { childList: true });
            });
          });
          times.push(t);
          if (i < 2) await click("dismiss");
        }
        await snap("hint1");
        assert.equal(await page.locator(".yes,.no").count(), 0);
        await click("more");
        await snap("hint2");
        await click("more");
        await snap("hint3");
        await click("applyHint");
        assert.equal((await state()).parts.length, 1);
        await click("undo");
        assert.equal((await state()).parts.length, 0);
        await click("note");
        await tap(0);
        await click("modeMenu");
        await click("mode3");
        await click("pen1");
        await line(0, 1);
        assert.equal((await state()).edges["0,1"], "JOIN");
        await click("pen0");
        await line(0, 1024);
        await snap("boundary");
        await fit();
        await page.reload();
        await click("resume");
        assert.equal((await state()).notes["0"], "☆");
        await click("note");
        await click("clearNotes");
        await click("undo");
        assert.equal((await state()).notes["0"], "☆");
        await click("note");
        page.on("dialog", (d) => d.accept());
        await click("options");
        await click("reset");
        await click("pen0");
        await line(0, 1);
        await click("hint");
        await wait("cause");
        await click("cause");
        await wait("fix0");
        await click("undo");
        await click("pen1");
        for (const [a, b] of [
          [0, 1],
          [0, 1024],
          [2, 1026],
          [1026, 1027],
        ])
          await line(a, b);
        await wait("skip");
        await click("options");
        await click("study");
        await wait("nextMove");
        await click("nextMove");
        await click("prevMove");
        await click("auto");
        await click("dismiss");
        await click("home");
        await click("school");
        await click("lesson0");
        await snap("lesson");
        await fit();
        for (const q of lessons[0][0].steps.at(-1).row) await tap(q);
        await wait("advance:enabled");
        await page.reload();
        await click("school");
        await click("continueLesson");
        for (const q of lessons[0][1].steps.at(-1).row) await tap(q);
        assert(
          await page.evaluate(() =>
            JSON.parse(localStorage.getItem("sb5-school")).done.includes(0),
          ),
        );
        await click("choose");
        await click("lesson8");
        await click("reject");
        await click("reason0");
        await wait("advance:enabled");
        if (width === 390) {
          await click("choose");
          await click("lesson9");
          for (const [j, item] of lessons[9].entries())
            for (const m of item.steps) {
              if (m.level === 1) for (const q of m.row) await tap(q);
              else {
                await click("reject");
                await click("reason" + j);
              }
              await wait("advance:enabled");
              if (j === 0 || m !== item.steps.at(-1)) await click("advance");
            }
          assert(
            await page.evaluate(() =>
              JSON.parse(localStorage.getItem("sb5-school")).done.includes(9),
            ),
          );
        }
        await click("choose");
        await click("backHome");
        await click("start");
        await wait("hint");
        await click("home");
        await page.evaluate(() => {
          const s = JSON.parse(localStorage.getItem("sb4-current"));
          for (const k of ["format", "edges", "notes", "excluded"]) delete s[k];
          s.past = [[]];
          delete s.s.hints;
          localStorage.setItem("sb4-current", JSON.stringify(s));
        });
        await page.reload();
        await click("resume");
        await click("modeMenu");
        await click("mode0");
        await click("zoom");
        await fit();
        await click("pan");
        await click("pan");
        await click("zoom");
        await page.evaluate(() => {
          document.querySelector("#hint").click();
          document.querySelector("#reset").click();
        });
        await page.waitForTimeout(200);
        assert.equal(await page.locator("#more").count(), 0);
        await tap(0);
        await page
          .locator(".board")
          .dispatchEvent("pointercancel", { isPrimary: true });
        assert.equal(await page.locator(".board .selected").count(), 0);
        if (width === 390) {
          await page.goto(url + "?lab");
          await click("tab12");
          await click("analyse5");
          await page.waitForFunction(() =>
            document.querySelector("#report5").textContent.includes("MOVE"),
          );
          assert(
            (await page.textContent("#report5")).includes('"verified": true'),
          );
          await click("tab13");
          await wait("stats5");
          assert((await page.textContent("#stats5")).includes("データ不足"));
        }
        assert.deepEqual(errors, []);
        logs.push({
          engine: engine.name(),
          width,
          times,
          heap: await page.evaluate(() => performance.memory?.usedJSHeapSize),
        });
        console.log(logs.at(-1));
        await page.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
  fs.writeFileSync(out + "browser.json", JSON.stringify(logs, null, 2));
}
