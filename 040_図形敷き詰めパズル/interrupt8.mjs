import { preview } from "vite";
import { chromium } from "playwright-core";
import fs from "node:fs";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4286 } });
const browser = await chromium.launch({ channel: "chrome" });
const result = [];
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  ctx.setDefaultTimeout(15000);
  const url = server.resolvedUrls.local[0];
  let p = await ctx.newPage();
  const click = (id) => p.locator("#" + id).click();
  const saved = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem("sb4-current")));
  const open = async () => {
    await p.goto(url);
    await p.getByText("オフライン利用可能", { exact: true }).waitFor();
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  };
  await open();
  await click("start");
  await click("modeMenu");
  await click("mode1");
  const one = async (row) => {
    for (const q of row)
      await p.locator('.board [data-q="' + q + '"]').press("Space");
    await click("confirm");
  };
  await one([0, 1, 1024]);
  const g = await saved();
  assert.equal(g.parts.length, 1);
  const session = await ctx.newCDPSession(p);
  await session.send("Page.setWebLifecycleState", { state: "frozen" });
  await p.waitForTimeout(1150);
  await session.send("Page.setWebLifecycleState", { state: "active" });
  assert.deepEqual((await saved()).parts, g.parts);
  result.push("freeze and resume");
  // Simulate interruption between the local journal write and the store transaction.
  await p.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...a) {
      if (a[1] === "readwrite" && localStorage.getItem("sb7-pending"))
        return { objectStore: () => ({ get: () => ({}) }) };
      return original.apply(this, a);
    };
  });
  await ctx.setOffline(true);
  await one([2, 1026, 1027]);
  assert(await p.evaluate(() => !!localStorage.getItem("sb7-pending")));
  await p.close({ runBeforeUnload: false });
  p = await ctx.newPage();
  await open();
  await click("gallery");
  await click("art0");
  assert.match(await p.innerText("#exhibit"), /1回完成/);
  assert(await p.evaluate(() => !localStorage.getItem("sb7-pending")));
  result.push("closed mid-save offline, recovered once");
  await click("home");
  await p.evaluate(async () => {
    const name = (await caches.keys()).find((k) =>
      k.startsWith("shape-bank-040:"),
    );
    const c = await caches.open(name);
    await c.delete(new URL("lessons.json", location.href));
  });
  await p.reload();
  await p.getByText("準備未完了", { exact: false }).waitFor();
  await click("gallery");
  await click("art0");
  assert.match(await p.innerText("#exhibit"), /1回完成/);
  result.push("incomplete cache reported, art retained");
  await ctx.setOffline(false);
  await p.evaluate(() => fetch("./lessons.json").then((r) => r.json()));
  await p.reload();
  await p.getByText("オフライン利用可能", { exact: true }).waitFor();
  result.push("repaired resource after reconnect");
  await p.evaluate(async () => {
    const c = await caches.open(
      (await caches.keys()).find((k) => k.startsWith("shape-bank-040:")),
    );
    await c.put(new URL("lessons.json", location.href), new Response("[]"));
  });
  await ctx.setOffline(true);
  await p.reload();
  await p.getByText("準備未完了", { exact: false }).waitFor();
  assert(
    await p.evaluate(() =>
      fetch("./lessons.json").then(
        () => false,
        () => true,
      ),
    ),
  );
  await ctx.setOffline(false);
  assert(
    await p.evaluate(() =>
      fetch("./lessons.json")
        .then((r) => r.text())
        .then((t) => t.length > 10),
    ),
  );
  await open();
  result.push("corrupt content rejected offline, repaired online");
  const contender = await ctx.newPage();
  await contender.goto(url);
  const retry = contender.getByText("再試行", { exact: true });
  await retry.waitFor();
  const crash = p.waitForEvent("crash");
  (await ctx.newCDPSession(p)).send("Page.crash").catch(() => {});
  await crash;
  await retry.click();
  await contender.locator("#start").waitFor();
  await contender.click("#gallery");
  await contender.click("#art0");
  assert.match(await contender.innerText("#exhibit"), /1回完成/);
  result.push("test renderer crash, takeover, one completion");
  console.log(result);
} finally {
  fs.writeFileSync(
    "results/v091/regression/interruption.json",
    JSON.stringify(result, null, 2),
  );
  await browser.close();
  server.httpServer.close();
}
