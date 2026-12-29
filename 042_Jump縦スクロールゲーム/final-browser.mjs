import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
const name = process.argv[2] || "chromium";
const browser = await { chromium, webkit }[name].launch();
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 680 } });
  const errors = [],
    results = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await p.addInitScript(() => {
    window.now = 1;
    performance.now = () => now;
    Math.random = () => 42 / 4294967296;
    window.requestAnimationFrame = (cb) => {
      window.frame = cb;
      return 1;
    };
    const stringify = JSON.stringify;
    JSON.stringify = function (item, ...args) {
      if (item?.stage?.ps && item?.sky && item?.b) window.game = item;
      return stringify(item, ...args);
    };
    window.run = (n) => {
      for (let i = 0; i < n; i++)
        window.frame((window.now += 1000 / 30 + 0.001));
    };
  });
  const load = async () => {
    await p.goto(pathToFileURL("index.html").href);
    await p.evaluate(() => run(1));
  };
  const click = (s) => p.evaluate((s) => document.querySelector(s).click(), s);
  const run = (n) => p.evaluate((n) => run(n), n);
  const shot = async (s) => {
    if (name === "chromium")
      await p.screenshot({ path: "final-media/" + s + ".png" });
  };
  const read = () =>
    p.evaluate(() => [
      game.a.seed,
      game.sky.id,
      game.a.tick,
      game.score,
      game.stage.seed,
      game.b.x,
      game.b.y,
    ]);
  const regular = () =>
    p.evaluate(() =>
      ["jump-infinity.best.1", "ji4.museum", "ji5.village", "ji3.profile"].map(
        (k) => localStorage.getItem(k),
      ),
    );
  await load();
  await shot("title");
  const initial = await regular();
  for (let i = 1; i <= 6; i++) {
    await click("#trials");
    if (i === 1) await shot("modes");
    await click('[data-rule="' + i + '"]');
    await click("#goTrial");
    await run(19);
    await shot("mode" + i);
    const row = await read();
    results.push(row);
    if (i === 6) {
      await click("#pause");
      await click("#exit");
      await click('[data-rule="6"]');
      await click("#goTrial");
      await run(19);
      assert.deepEqual(await read(), row);
    }
    await p.evaluate(() => {
      game.b.y = game.cam - 300;
      game.b.vy = -120;
      run(1);
    });
    await click("#again");
    await run(2);
    await click("#pause");
    await click("#exit");
    await click("#homeBtn");
  }
  assert.deepEqual(await regular(), initial);
  const scores = await p.evaluate(
    () => JSON.parse(localStorage.getItem("jump-infinity.v2")).records,
  );
  assert.equal(Object.keys(scores).length, 6);
  await click("#spectate");
  await p.evaluate(() => {
    document.querySelector("#origin").selectedIndex = 19;
  });
  await shot("auto");
  await click("#goAuto");
  await run(162);
  await shot("watch");
  await click("#pause");
  await shot("paused");
  await click("#clip0");
  await run(140);
  await click("#hide");
  await run(2);
  assert(
    await p.evaluate(() =>
      document.querySelector("#hud").classList.contains("watchClean"),
    ),
  );
  await click("#hud");
  await run(2);
  await p.evaluate(() => {
    game.b.y = game.cam - 300;
    game.b.vy = -400;
    run(3);
  });
  await click("#pause");
  const text = await p.textContent("#card");
  console.log(text.slice(0, 90));
  assert(text.includes("再開 1回"));
  await click("#exit");
  assert.deepEqual(await regular(), initial);
  const views = [];
  for (let i = 0; i < 3; i++) {
    await click("#settings");
    await p.evaluate((i) => {
      const d = document.querySelector("#display");
      d.selectedIndex = i;
      d.onchange();
    }, i);
    await click("#done");
    await click("#play");
    await run(23);
    views.push(await read());
    await shot("display" + i);
    await click("#pause");
    await click("#exit");
  }
  assert.deepEqual(views[0], views[1]);
  assert.deepEqual(views[1], views[2]);
  await click("#play");
  await run(1);
  // Boundary fixture in the normal path. Advance altitude only for this ceremony check.
  await p.evaluate(() => {
    game.peak = 1000000;
    game.cam = 999900;
    game.b.y = 1000000;
    game.stage.top.y = 1000000;
    game.stage.top.base = 1000000;
    game.stage.ps = [game.stage.top];
    run(1);
  });
  await p.waitForTimeout(1350);
  await shot("achievement");
  await click("#continueSky");
  await run(6);
  const reward = await p.evaluate(() => [
    !!JSON.parse(localStorage.getItem("ji5.village")).infinity,
    !!JSON.parse(localStorage.getItem("ji4.museum"))["title/infinity"],
    JSON.parse(localStorage.getItem("ji3.highlights4"))[0].name,
    game.sky.id,
    game.a.tick,
  ]);
  console.log(scores, views, reward);
  assert(
    reward[0] &&
      reward[1] &&
      reward[2] === "無限の旅人" &&
      reward[3] === 19 &&
      reward[4] > 8,
  );
  await click("#pause");
  await click("#exit");
  await click("#museum");
  await click("#card details summary");
  await p.waitForTimeout(1250);
  await shot("collection");
  assert.deepEqual(errors, []);
  writeFileSync(
    "final-media/" + name + "-ui.json",
    JSON.stringify({ results, scores, views, reward, errors }, null, 2),
  );
} finally {
  await browser.close();
}
