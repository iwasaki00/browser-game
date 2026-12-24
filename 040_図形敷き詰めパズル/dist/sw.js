const revision='f43e818c4ee9e6ffde64', files={"assets/dualLab-ANoAS1ny.js":"3d727a2d33df302ceb4da7c79a65a281602314fe9309c6d0bc34d4b48e6a116d","assets/dualLab-DlD1dJCa.css":"2e65e7f6e462ce1546e266d660245b4c26a1c93568984bd21dabbc081aec383f","assets/dualWorker-D1H9V9ec.js":"25e88a23403c7a4017897d3e41a29dfc38299f4e9d4a1d72a2e5fd8a44517087","assets/forgeWorker-CwDwdEBk.js":"2e07b3361848df57ff31ae8bc5df16d14dfa27bd1317e99229e67dc5e95de76a","assets/guideWorker-wr9m4-31.js":"dea163a7c179533203b0a51b030704ed60353c49f169ec7d30e2dcbf6c00571d","assets/index-BEJ27YAr.js":"a9c0b3a5dfc352acb78b542c1f5cb3424330aafdd2440188a54914b4f6393d1a","assets/index-Cb4AiMaz.css":"d8629fa28af50e136b04b3247f5f56f58ab8273a738a74e9a8d37b0e6a92efc1","assets/infinite-rEQIXmmq.js":"a38440410cdd11f269774b26f9c78bdfe812986b3025a14edb7a18bafffafc9b","assets/main-ChEpeXgZ.js":"23ca64086d90cd3442f626f3beabbd6293bc4be84e47467987a18fb4a35168cc","assets/main-DYdG20W7.css":"df15ff63b2d0a4590456c789e8303430bce2df8ded7fabc9edecbc9ef94bdf0b","assets/player-CDrVlUcz.css":"73ed5efadcec80d797cf2d631e750e277452e7028de504f046f7eb096c736ace","assets/player-DPiHNQoz.js":"9f5f62c57f7d744231dcfafee7dec38ea5109ea0397c4ea1f775e4b4a993360a","assets/screen-BO6TQlJf.json":"8a5e417d3f876d47c049566c5b59786fdccff1be93055f5656df1e455f8bf793","assets/structureWorker-Bcq6gGAP.js":"6c68f6cb41d29f6c7313b64639cb92a6f3b16317ed4294b3febf8551cd6598dd","assets/study-DlN0Pz_o.json":"c67816bc58d92d61f583c6284b2c8d973bd8571710d775e0a1b2b47ec88e02d5","assets/visual-DSQshrsa.js":"6e9c28929d4936ce12df87b138c3a9ae2dacb10470438c81862603b0ea24168f","assets/worker-BSYb7Sc0.js":"788ce71b559523dd92e67562b2c82ce07c2d4006ec14af594d6b1ac378450ed9","dual94.json":"3dcb3122782d9dc7e52b836a61c1dd07b16775bca7e4cc6d7cede980778f5149","dual95.json":"a2623c33554c06bdb92e5aad2d5419791de2943a47a2217dc3a909b68d106b6b","glass-180.png":"d4817339d5fdb88fbd2bc6614d762738822812c019a609d4afa0bb99bcc6809b","glass-192.png":"b75bccb24f33e52b03fcce7d486b1bd53251d162672c804871cda980697d28cd","glass-512.png":"6377dd46fe75339fdb9014dfe65dc1cf9266da0504bf20a5320fbfbd15524fc9","index.html":"91c871b305fea2acea889fb52c3fa45b50c1722fd1e62444bce98443b6f5a707","lessons.json":"503f0c7b1757dd5e7e125de4142d93d1de4d2b4f5d4e251ff8e4dd64a722d7fd","manifest.webmanifest":"f56797bb40141ef0684021e8a03a235925eb70610721912a642a300843726049","mini-study.json":"e8cf58a9930c8e7395d3e62534ac6ce8a8cddc5b8df644f3c40a9beb85abaa75","mini.json":"b2467eab4460c7b372be252184142dce38308f37258ceddbfe7da84ad4ba1f48","ranks.json":"e266c31631fdb5eda07ce5372b9d0e05a5e2eaa14c62ed9bf014c963082d346e","set.json":"87c102a7b49663b61d729e7a93e81191e0650eff96af9cee6662c401f4fdd17a"};
const root = self.registration.scope;
const prefix = "shape-bank-040:" + root + ":";
const version = prefix + revision;
const paths = Object.keys(files).map((f) => new URL(f, root).href);
async function intact(response, hash) {
  if (!response?.ok || response.redirected) return false;
  try {
    const digest = await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer());
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("") === hash;
  } catch {
    return false;
  }
}
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      try {
        for (const [file, hash] of Object.entries(files)) {
          const url = new URL(file, root);
          const response = await fetch(url, { cache: "no-store" });
          if (!(await intact(response, hash)))
            throw Error("Version mismatch " + file);
          await cache.put(url, response);
        }
      } catch (err) {
        await caches.delete(version);
        throw err;
      }
    })(),
  ),
);
// No skipWaiting. Existing clients stay on their complete release.
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith(prefix) && k !== version) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("message", (e) => {
  if (e.data === "check")
    e.waitUntil(
      (async () => {
        const ready = await (async () => {
          const cache = await caches.open(version);
          for (const url of paths) {
            if (!(await intact(await cache.match(url), files[url.slice(root.length)]))) return false;
          }
          return true;
        })().catch(() => false);
        e.source?.postMessage({ type: "availability", ready });
      })(),
    );
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !u.href.startsWith(root)) return;
  u.search = "";
  u.hash = "";
  const url = u.href === root ? root + "index.html" : u.href;
  if (!paths.includes(url)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(version);
      const cached = await cache.match(url).catch(() => undefined);
      const hash = files[url.slice(root.length)];
      if (await intact(cached, hash)) return cached;
      const response = await fetch(url, { cache: "no-store" });
      if (!(await intact(response, hash))) return Response.error();
      await cache.put(url, response.clone()).catch(() => {});
      return response;
    })(),
  );
});
