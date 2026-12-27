import { chromium, webkit } from "playwright";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const movie = process.argv.includes("--movie");
const out = "living-media";
await mkdir(out, { recursive: true });
const server = createServer(async (req, res) => {
  const k = req.url === "/" ? "index.html" : req.url.slice(1);
  const mime = {
    "index.html": "text/html",
    "style.css": "text/css",
    "dist/game.js": "application/javascript",
  }[k];
  if (!mime) return res.end();
  res.setHeader("Content-Type", mime + ";charset=utf-8");
  res.end(await readFile(k));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
for (const engine of movie ? [chromium] : [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const size = { width: 360, height: 680 };
    const p = await browser.newPage({
      viewport: size,
      recordVideo: movie ? { dir: ".tmp-movie", size } : undefined,
      acceptDownloads: true,
    });
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.stack);
    });
    p.setDefaultTimeout(6500);
    const click = (id) => p.click("#" + id),
      select = (id, n) => p.selectOption("#" + id, String(n)),
      wait = (n) => p.waitForTimeout(n);
    const save = () => p.evaluate(() => localStorage.getItem("ji5.village"));
    const shot = async (name) => {
      await wait(movie ? 450 : 90);
      if (movie) await p.screenshot({ path: out + "/" + name + ".png" });
    };
    const go = async (i) => {
      await click("living");
      await click("page" + i);
    };
    const site = async (i) => p.click('[data-site="' + i + '"]');
    const close = () => click("vClose");
    const lab = () => click("vPlay");
    await p.addInitScript(() => {
      Math.random = () => 2 / 4294967296;
    });
    await p.goto("http://127.0.0.1:" + server.address().port);
    await click("village");
    await go(21);
    await click("beginLab");
    const initial = await save();
    for (let n = 1; n <= 4; n++) {
      await click("lv" + n);
      await shot("level-" + n);
      assert.match(await p.textContent("#vTop"), new RegExp("Lv." + n));
      if (movie) await wait(1100);
      if (n < 4) await lab();
    }
    await go(19);
    for (const action of [0, 2, 5, 7, 11, 13, 14, 15, 16, 17, 18]) {
      await select("pose", action);
      await select("actor", action % 8);
      await wait(movie ? 820 : 45);
    }
    const capture = async (id) =>
      Buffer.from(
        await p
          .locator("#" + id)
          .evaluate((el) => el.toDataURL().split(",")[1]),
        "base64",
      );
    const a = await capture("atlas");
    await wait(230);
    const b = await capture("atlas");
    assert(!a.equals(b));
    if (movie) await writeFile(out + "/gallery.png", a);
    await close();
    await lab();
    await select("speed", 2);
    await close();
    await wait(movie ? 4300 : 1350);
    await shot("life");
    await lab();
    await select("speed", 1);
    await select("party", 4);
    await click("fest");
    await wait(movie ? 2650 : 300);
    await shot("festival");
    if (movie) await wait(2200);
    await site(3);
    await shot("garden");
    await click("breed0");
    await wait(movie ? 2000 : 120);
    if(movie){
      for(const stage of [0,1,2,3,4]){
        await close();await lab();await select("growth",stage);await close();await site(3)
        await wait(1100)
      }
      await shot("bloom")
    }
    await close();
    await site(4);
    await select("aquatime", 4);
    await shot("tank");
    const t = await capture("view");
    await wait(movie ? 3500 : 200);
    assert(!t.equals(await capture("view")));
    await close();
    await lab();
    await click("demoTrip");
    await wait(movie ? 3100 : 300);
    await shot("mini");
    if (movie) await wait(2100);
    await close();
    await lab();
    await select("speed", 4);
    await close();
    await wait(2100);
    await lab();
    await select("speed", 1);
    await close();
    await go(13);
    await shot("friends");
    if (movie) await wait(1600);
    await close();
    await go(14);
    await shot("diary");
    if (await p.locator('[id^="pin"]').count())
      await p.locator('[id^="pin"]').first().click();
    await close();
    await go(15);
    await shot("news");
    if (movie) await wait(1200);
    await close();
    await go(17);
    await select("rate", 2);
    await wait(movie ? 4100 : 1200);
    await shot("history");
    await close();
    await click("living");
    await click("observe");
    await select("follow", 1);
    await click("hideUI");
    await wait(movie ? 3200 : 450);
    await shot("observer");
    await p.mouse.click(166, 310);
    await click("obsExit");
    assert.equal(await save(), initial);
    await lab();
    await shot("lab");
    if (!movie) {
      await click("study30");
      await p.waitForFunction(() =>
        document.querySelector("#study").textContent.includes("stuck"),
      );
      await select("population", 5);
      await click("paths");
    }
    await click("endLab");
    assert.equal(JSON.parse(await save()).runs, 0);
    assert.equal(await p.locator(".lot").count(), 1);
    if (movie) {
      const video = p.video();
      await p.close();
      execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-y",
        "-i",
        await video.path(),
        "-vf",
        "scale=720:1360:flags=neighbor",
        "-an",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        out + "/living.mp4",
      ]);
    } else {
      await click("vPlay");
      await p.waitForSelector("#visit", { timeout: 15000 });
      await click("visit");
      const baseline = await p.evaluate(() => [
        localStorage.getItem("jump-infinity.best.1"),
        localStorage.getItem("ji3.profile"),
        localStorage.getItem("ji4.museum"),
      ]);
      await go(18);
      if (engine === chromium) {
        const dl = p.waitForEvent("download");
        await click("card0");
        const bytes = await readFile(await (await dl).path());
        assert.equal(bytes.toString("ascii", 1, 4), "PNG");
        await writeFile(out + "/postcard.png", bytes);
      }
      await click("zoneVisit0");
      await click("pause");
      await click("exit");
      assert.equal(JSON.parse(await save()).runs, 1);
      assert.deepEqual(
        await p.evaluate(() => [
          localStorage.getItem("jump-infinity.best.1"),
          localStorage.getItem("ji3.profile"),
          localStorage.getItem("ji4.museum"),
        ]),
        baseline,
      );
      await go(20);
      if (engine === chromium) {
        const dl = p.waitForEvent("download");
        await click("exportSave");
        const file = await readFile(await (await dl).path());
        const archived = JSON.parse(JSON.parse(file).values["ji5.village"]);
        assert.equal(archived.runs, 1);
        p.once("dialog", (d) => d.accept());
        await Promise.all([
          p.waitForEvent("load"),
          p.setInputFiles("#importSave", {
            name: "backup.json",
            mimeType: "application/json",
            buffer: file,
          }),
        ]);
        await click("village");
        assert.equal(JSON.parse(await save()).runs, 1);
      } else await close();
      for (let j = 0; j < 6; j++) {
        await click("vPlay");
        await click("pause");
        await click("exit");
        await click("village");
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      movie ? "movie" : "controls, LAB isolation, training, scene switches",
      "OK",
    );
  } catch (e) {
    server.close();
    throw e;
  } finally {
    await browser.close();
  }
}
server.close();
