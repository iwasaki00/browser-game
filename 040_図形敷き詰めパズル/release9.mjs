import { watch, result } from "./measure92.mjs";
const geometry = [];
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createHash } from "node:crypto";
const base = path.basename(process.cwd()) + "/dist/";
const read = (f) => fs.readFileSync("dist/" + f);
const digest = (b) => createHash("sha256").update(b).digest("hex");
const sw = read("sw.js").toString();
const files = JSON.parse(sw.split("files=")[1].split(";")[0]);
assert.deepEqual(
  Object.keys(files),
  fs
    .readdirSync("dist", { recursive: true })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f !== "sw.js" && fs.statSync("dist/" + f).isFile())
    .sort(),
);
for (const [file, hash] of Object.entries(files)) {
  assert.equal(digest(read(file)), hash);
  assert(!/\.map$|node_modules|^src\//.test(file));
  if (/\.(js|html|css)$/.test(file)) {
    const body = read(file).toString();
    assert(
      !/\/\/localhost|127\.0\.0\.1|[A-Z]:\\\\|console\.(log|debug)\(|@vite\/client|(?:href|src)="\//.test(
        body,
      ),
      file,
    );
    for (const url of body.match(/https?:\/\/[^"' ]+/g) || [])
      assert(url.startsWith("http://www.w3.org/"), url);
  }
}
const manifest = JSON.parse(read("manifest.webmanifest"));
assert.equal(manifest.display, "standalone");
assert.equal(manifest.scope, "./");
assert.equal(manifest.start_url, "./index.html");
for (const n of [180, 192, 512]) {
  const png = read("glass-" + n + ".png");
  assert.equal(png.readUInt32BE(16), n);
  assert.equal(png.readUInt32BE(20), n);
}
const menuOnly = process.argv.includes("--menu-only");
const old = path.join(process.env.TEMP, menuOnly ? "sb040-v95-original-qa" : "sb040-v8-original-qa");
if (menuOnly) {
  const previous = f => fs.readFileSync(path.join(old, f));
  assert(read("mini.json").equals(previous("mini.json")));
  const content = b => JSON.parse(b).map(({versions, ...p}) => p);
  assert.deepEqual(content(read("dual95.json")), content(previous("dual95.json")));
  const revision = b => b.toString().split(", files=")[0].slice(0, 37);
  assert.notEqual(revision(sw), revision(previous("sw.js")));
  console.log(Object.keys(files).length, "hashes verified", revision(previous("sw.js")), "->", revision(sw));
}
for (const f of ["set.json", "lessons.json", "ranks.json"])
  assert(read(f).equals(fs.readFileSync(path.join(old, f))));
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(
    new URL(req.url, "http://localhost").pathname.slice(1),
  );
  const menu = ["index.html", "menu.css", "menu.js"].includes(name);
  const f = name.slice(base.length);
  if (
    !menu &&
    !(name.startsWith(base) && (Object.hasOwn(files, f) || f === "sw.js"))
  ) {
    res.writeHead(404);
    return res.end();
  }
  res.setHeader(
    "Content-Type",
    {
      js: "application/javascript",
      css: "text/css",
      html: "text/html",
      png: "image/png",
      webmanifest: "application/manifest+json",
    }[name.split(".").pop()] || "application/json",
  );
  res.end(menu ? fs.readFileSync("../" + name) : read(f));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = "http://127.0.0.1:" + server.address().port + "/";
let runs = [];
try {
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(
      engine === chromium ? { channel: "chrome" } : {},
    );
    try {
      modes: for (let mode = 0; mode < 4; mode++)
        for (let theme = 0; theme < 4; theme++) {
          const p = await b.newPage({
            viewport: { width: 390, height: 844 },
            hasTouch: true,
            isMobile: true,
          });
          const errors = [];
          p.on("pageerror", (e) => errors.push(e.message));
          p.on("request", (r) => {
            if (/^https?:/.test(r.url()) && !r.url().startsWith(origin))
              errors.push(r.url());
          });
          p.setDefaultTimeout(menuOnly ? 25000 : 8500);
          if (!mode && !theme) {
            await p.goto(origin + "index.html");
            await p.locator('a[href*="040_"]').first().click();
          } else await p.goto(origin + base + "index.html");
          await p.locator("#start").waitFor();
          assert.equal(decodeURI(p.url()), origin + base + "index.html");
          assert.match(await p.innerText("footer"), /1\.0\.0/);
          assert.equal(
            await p.locator("#bench:visible,#solver:visible").count(),
            0,
          );
          if (menuOnly) {
            await p.screenshot({path: "results/v100/" + engine.name() + "-menu040.png"});
            await p.click("#start");
            await p.waitForSelector("#surface");
            assert.deepEqual(errors, []);
            console.log(engine.name(), "040 -> v1.0.0 -> board OK");
            await p.close();
            break modes;
          }
          if (engine === chromium && !mode && !theme) {
            await p.getByText("オフライン利用可能", { exact: true }).waitFor();
            assert.equal(
              decodeURI(
                await p.evaluate(
                  async () => (await navigator.serviceWorker.ready).scope,
                ),
              ),
              origin + base,
            );
          }
          const click = (id) => p.click("#" + id);
          await click("settings");
          await p.click("#cat1");
          await p.selectOption("#motion", theme % 2 ? "0" : "2");
          await click("home");
          await click("start");
          await click("modeMenu");
          await click("mode" + mode);
          await p.click("#options");
          await p.selectOption("#liveTheme", { index: theme });
          await p.click("#closeOptions");
          const tile = (q) => p.locator('.board i[data-q="' + q + '"]');
          await p.locator(".board").scrollIntoViewIfNeeded();
          const center = async (q) => {
            let a = await tile(q).boundingBox();
            return [a.x + a.width / 2, a.y + a.height / 2];
          };
          if (mode === 0) {
            for (const [a, b, c] of [
              [1024, 0, 1],
              [2, 1026, 1027],
            ]) {
              await p.mouse.move(...(await center(a)));
              await p.mouse.down();
              await p.mouse.move(...(await center(b)));
              if (a === 2) await watch(p);
              await p.mouse.move(...(await center(c)));
              await p.mouse.up();
            }
          } else if (mode === 1) {
            for (const row of [
              [0, 1, 1024],
              [2, 1026, 1027],
            ]) {
              for (const q of row) await tile(q).tap();
              if (row[0] === 2) await watch(p);
              await click("confirm");
            }
          } else if (mode === 2) {
            await tile(0).tap();
            for (let i = 0; i < 3; i++) await click("rotate");
            await watch(p);
            await tile(2).tap();
          } else {
            await click("pen0");
            await p.locator(".board").scrollIntoViewIfNeeded();
            const [x, y] = await center(1),
              [z] = await center(2);
            await watch(p);
            await p.touchscreen.tap((x + z) / 2, y);
          }
          await p.getByText("作品を保存しました", { exact: true }).waitFor();
          geometry.push({
            engine: engine.name(),
            mode,
            theme,
            ...(await result(p)),
          });
          fs.writeFileSync("results/v100/modes.json", JSON.stringify(geometry));
          await click("home");
          await click("dashboard");
          await p.locator("#badges").waitFor();
          assert.deepEqual(
            await p.locator("#badges .earned").allTextContents(),
            ["✓ 初クリア", "✓ ヒントなし"],
          );
          assert.deepEqual(errors, []);
          runs.push([engine.name(), mode, theme]);
          fs.writeFileSync(
            "results/v100/regression/release.json",
            JSON.stringify({ runs, files }, null, 2),
          );
          console.log(runs.at(-1));
          await p.close();
        }
    } finally {
      await b.close();
    }
  }
} finally {
  server.close();
}
