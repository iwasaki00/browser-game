import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 360, height: 680 } });
    p.setDefaultTimeout(6000);
    const errors = [],
      click = (id) => p.click("#" + id);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(pathToFileURL("index.html").href);
    const best = () =>
      p.evaluate(() => localStorage.getItem("jump-infinity.best.1"));
    await p.evaluate(() =>
      localStorage.setItem("jump-infinity.best.1", "123456"),
    );
    await p.reload();
    assert.equal(await p.textContent("#best"), "123456");
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [1100, 820],
      [360, 680],
    ]) {
      await p.setViewportSize({ width, height });
      assert(
        await p.evaluate(() =>
          [...document.querySelectorAll("#home button")].every((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.bottom <= innerHeight &&
              r.top >= 0 &&
              b.scrollWidth <= b.clientWidth &&
              document.elementFromPoint(
                r.x + r.width / 2,
                r.y + r.height / 2,
              ) === b
            );
          }),
        ),
        engine.name() + width,
      );
    }
    const shot = async (name) => {
      if (engine === chromium)
        await p.screenshot({ path: "polish-media/" + name + ".png" });
    };
    await shot("title");
    await click("help");
    await shot("help");
    await click("homeBtn");
    await click("settings");
    await click("done");
    await click("play");
    await click("pause");
    await click("exit");
    await click("records");
    await shot("records");
    assert.equal(await p.locator("#card").evaluate(e => e.scrollWidth <= e.clientWidth),true);
    const upload = (buffer) =>
      p.setInputFiles("#importSave", {
        name: "test.json",
        mimeType: "application/json",
        buffer,
      });
    const waitNote = (s) =>
      p.waitForFunction(
        (s) => document.querySelector("#archiveNote")?.textContent.includes(s),
        s,
      );
    await upload(Buffer.from("{}"));
    await waitNote("復元できません");
    assert.equal(await best(), "123456");
    const dl = p.waitForEvent("download");
    await click("exportSave");
    const file = await readFile(await (await dl).path());
    assert.equal(JSON.parse(file).version, 5);
    await p.evaluate(() => localStorage.setItem("jump-infinity.best.1", "789"));
    let message = "";
    p.once("dialog", async (d) => {
      message = d.message();
      await d.dismiss();
    });
    await upload(file);
    await waitNote("取り消し");
    assert.match(message, /123,456/);
    assert.equal(await best(), "789");
    p.once("dialog", (d) => d.accept());
    await Promise.all([p.waitForEvent("load"), upload(file)]);
    assert.equal(await best(), "123456");
    await click("village");
    await click("living");
    await click("page20");
    await upload(Buffer.from("bad"));
    await waitNote("復元できません");
    await click("vClose");
    assert.deepEqual(errors, []);
    console.log(engine.name(), "PASS");
  } finally {
    await browser.close();
  }
}
