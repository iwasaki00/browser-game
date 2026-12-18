import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { daily } from "./src/progress.ts";
const old = path.join(process.env.TEMP, "sb040-v7-original-qa");
const canUpgrade = fs.existsSync(path.join(old, "index.html"));
let phase = canUpgrade ? "legacy" : "current",
  broken = false;
const scope = "/040/dist/";
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = pathname.slice(scope.length) || "index.html";
  if (
    !pathname.startsWith(scope) ||
    !/^([a-zA-Z0-9_-]+\/)?[a-zA-Z0-9_-]+\.[a-z]+$/.test(file)
  ) {
    res.writeHead(404);
    return res.end();
  }
  const name = path.join(phase === "legacy" ? old : "dist", file);
  if (!fs.existsSync(name)) {
    res.writeHead(404);
    return res.end();
  }
  const ext = path.extname(name);
  const mime =
    {
      ".js": "application/javascript",
      ".css": "text/css",
      ".html": "text/html",
      ".png": "image/png",
      ".webmanifest": "application/manifest+json",
    }[ext] ?? "application/json";
  if (broken && file === "lessons.json") {
    req.socket.destroy();
    return;
  }
  res.writeHead(200, { "Content-Type": mime, "Cache-Control": "no-store" });
  if (file === "sw.js" && phase === "upgrade")
    return res.end(
      fs
        .readFileSync(name, "utf8")
        .replace("const revision='", "const revision='test-"),
    );
  res.end(fs.readFileSync(name));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const url = "http://127.0.0.1:" + server.address().port + scope + "index.html";
const browser = await chromium.launch({ channel: "chrome" });
const log = [];
function pass(s) {
  log.push(s);
  console.log(s);
  fs.writeFileSync("results/v8/offline.json", JSON.stringify(log, null, 2));
}
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    timezoneId: "America/New_York",
  });
  let p = await ctx.newPage();
  ctx.setDefaultTimeout(18000);
  const click = (id) => p.click("#" + id);
  const wait = (id) => p.waitForSelector("#" + id);
  const ready = () =>
    p.waitForFunction(() =>
      document
        .querySelector("#availability")
        ?.innerText.includes("オフライン利用可能"),
    );
  const state = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
  const errors = [];
  ctx.on("page", (page) => page.on("pageerror", (e) => errors.push(e.message)));
  await p.goto(url);
  await click("start");
  await click("mode1");
  await p.locator('.board [data-q="0"]').first().tap();
  await p.locator('.board [data-q="1"]').tap();
  await p.locator('.board [data-q="1024"]').tap();
  await click("confirm");
  const g = await state();
  assert.equal(g.parts.length, 1);
  phase = "current";
  await p.reload();
  await ready();
  await wait("resume");
  assert.deepEqual((await state()).parts, g.parts);
  if (canUpgrade) pass("v0.7.0 to v0.8.0 with played board");
  assert.equal(
    await p.evaluate(
      async () => new URL((await navigator.serviceWorker.ready).scope).pathname,
    ),
    scope,
  );
  pass("ready and scope");
  const second = await ctx.newPage();
  await second.goto(url);
  await second.getByText("再試行", { exact: true }).waitFor();
  assert.equal(
    await second.locator("#start,#settings,#restore6,#hint").count(),
    0,
  );
  assert.equal(second.workers().length, 0);
  await second.close();
  pass("second tab blocked before settings, workers, restore or play");
  await ctx.setOffline(true);
  await p.reload();
  await ready();
  await click("resume");
  await wait("hint");
  assert.equal((await state()).parts.length, 1);
  await click("hint");
  await click("dismiss");
  await click("home");
  pass("offline navigation, resume and hint");
  await click("journey");
  await wait("stage0");
  await click("home");
  await click("school");
  await click("lesson0");
  await wait("choose");
  await click("choose");
  await click("backHome");
  await click("daily");
  await click("dailyStart");
  await wait("hint");
  const d = await p.evaluate(() =>
    JSON.parse(localStorage.getItem("sb6-daily")),
  );
  assert.equal(d.a.number, daily(d.day).index + 1);
  await click("home");
  await click("infinite");
  await click("g0");
  await wait("hint");
  assert.equal((await state()).s.source, "A7");
  await click("home");
  await click("collectionLink");
  await p.locator("#collection button").first().click();
  await click("produce");
  await click("generated");
  await wait("hint");
  assert.equal((await state()).a.checks.exact, "UNIQUE");
  await click("home");
  await click("gallery");
  await p.waitForSelector("#walls", { state: "attached" });
  assert(await p.locator("#walls").count());
  await click("home");
  pass(
    "offline journey, tutorial, daily, A7, collection, targeted generation, gallery",
  );
  await ctx.setOffline(false);
  await click("resume");
  await wait("hint");
  const prior = await state();
  phase = "upgrade";
  broken = true;
  const update = () =>
    p.evaluate(async () => {
      const r = await navigator.serviceWorker.ready;
      return new Promise(async (resolve, reject) => {
        const check = () => {
          const w = r.installing;
          if (!w) return;
          w.onstatechange = () => {
            if (["installed", "redundant"].includes(w.state)) resolve(w.state);
          };
        };
        r.addEventListener("updatefound", check, { once: true });
        setTimeout(() => reject(Error("update timeout")), 20000);
        try {
          await r.update();
          check();
        } catch (e) {
          reject(e);
        }
      });
    });
  assert.equal(await update(), "redundant");
  assert(await p.locator("#hint").count());
  broken = false;
  pass("interrupted install keeps active game");
  assert.equal(await update(), "installed");
  await p.waitForFunction(() =>
    document
      .querySelector("#availability")
      .textContent.includes("更新があります"),
  );
  assert.equal((await state()).s.start, prior.s.start);
  await click("home");
  await p.close();
  p = await ctx.newPage();
  await p.goto(url);
  await ready();
  await wait("resume");
  assert.equal((await state()).s.start, prior.s.start);
  const keys = await p.evaluate(() => caches.keys());
  assert.equal(keys.filter((k) => k.startsWith("shape-bank-040:")).length, 1);
  assert(keys.some((k) => k.includes("test-")));
  pass(
    "update notification, no forced reload, apply after close, new cache, saved board",
  );
  await ctx.setOffline(true);
  await p.reload();
  await click("resume");
  await wait("hint");
  pass("offline restart after update");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
