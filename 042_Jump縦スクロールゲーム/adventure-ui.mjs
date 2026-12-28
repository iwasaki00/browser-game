import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const b = await chromium.launch();
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  const snap = async (n) => {
    await p.waitForTimeout(270);
    await p
      .locator("#game")
      .screenshot({ path: "adventure-media/" + n + ".png" });
  };
  await p.goto(pathToFileURL("index.html").href);
  await snap("home");
  await p.click("#adventure");
  await snap("map");
  for (let i = 6; i < 12; i++) {
    await p.click("[data-sky='" + i + "']");
    await p.click("#fly");
    await p.waitForTimeout(250);
    await p.click("#pause");
    await p.click("#exit");
  }
  await p.click("#skyVillage");
  await p.click("#living");
  await p.click("#page16");
  await snap("team");
  await p.click("#depart");
  await p.waitForTimeout(1200);
  await snap("away");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
