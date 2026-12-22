const revision='b27f0c25dba7d090f365', files={"assets/dualLab-DlD1dJCa.css":"2e65e7f6e462ce1546e266d660245b4c26a1c93568984bd21dabbc081aec383f","assets/dualLab-Sy_gHVpA.js":"3dcc1439cb20045e4296dacf69918a0646aa5d8d65d8324e06d477fcc11555d7","assets/dualWorker-D1H9V9ec.js":"25e88a23403c7a4017897d3e41a29dfc38299f4e9d4a1d72a2e5fd8a44517087","assets/forgeWorker-X3lYsCcM.js":"d5588b0c221cf3384fe9c3566fc5063d46a0b005fd120f813daec8475e1c21b6","assets/guideWorker-DPmRy_oS.js":"4d2245ea1aeebf72c301aed50d8958cec245156b83221baa4c4ade8dee7f9246","assets/index-Cb4AiMaz.css":"d8629fa28af50e136b04b3247f5f56f58ab8273a738a74e9a8d37b0e6a92efc1","assets/index-o1WA8gYp.js":"78549249b2b7773c1ff1f430ec505db9352a1a7c57c6f5b141672193e4c0fe1f","assets/infinite-BggM0uYs.js":"e6d0ff88b033005cb3707a62d96bc7a612bfe4d6a42401ff4cf93b916de748b0","assets/main-DYdG20W7.css":"df15ff63b2d0a4590456c789e8303430bce2df8ded7fabc9edecbc9ef94bdf0b","assets/main-Dc2v2eow.js":"fb516c1dad8626344f69a8ea8bb734e824d8044322e5b68acb992abf511ec3cf","assets/player-BHeIJilE.css":"6d08dcfeda3c71d5101cc40435cc13afbb70c445e31fcfd087dd0184d1735371","assets/player-CB7PdDBl.js":"a53f188af2514f19e56d6eec66eb2cb4fcc0049ce7d1bdb5cfbef39179fb70fd","assets/screen-BO6TQlJf.json":"8a5e417d3f876d47c049566c5b59786fdccff1be93055f5656df1e455f8bf793","assets/structureWorker-AL8DLXcP.js":"8637a4f5daddc37cd399269fa5b284ced6271949a97a02beb428fe6d224b41a8","assets/study-DlN0Pz_o.json":"c67816bc58d92d61f583c6284b2c8d973bd8571710d775e0a1b2b47ec88e02d5","assets/visual-BZ0J6WAd.js":"b46f8ba877cf50d72e8a99d37e52392d976d9a837367b4c4fc0107450e85c7ee","assets/worker-BSYb7Sc0.js":"788ce71b559523dd92e67562b2c82ce07c2d4006ec14af594d6b1ac378450ed9","dual94.json":"3dcb3122782d9dc7e52b836a61c1dd07b16775bca7e4cc6d7cede980778f5149","glass-180.png":"d4817339d5fdb88fbd2bc6614d762738822812c019a609d4afa0bb99bcc6809b","glass-192.png":"b75bccb24f33e52b03fcce7d486b1bd53251d162672c804871cda980697d28cd","glass-512.png":"6377dd46fe75339fdb9014dfe65dc1cf9266da0504bf20a5320fbfbd15524fc9","index.html":"4683871e3a9008dd8e7c18e7602df4c055207efa865e2cd8d4233fecffc69071","lessons.json":"503f0c7b1757dd5e7e125de4142d93d1de4d2b4f5d4e251ff8e4dd64a722d7fd","manifest.webmanifest":"f56797bb40141ef0684021e8a03a235925eb70610721912a642a300843726049","mini-study.json":"e8cf58a9930c8e7395d3e62534ac6ce8a8cddc5b8df644f3c40a9beb85abaa75","mini.json":"b2467eab4460c7b372be252184142dce38308f37258ceddbfe7da84ad4ba1f48","ranks.json":"e266c31631fdb5eda07ce5372b9d0e05a5e2eaa14c62ed9bf014c963082d346e","set.json":"87c102a7b49663b61d729e7a93e81191e0650eff96af9cee6662c401f4fdd17a"};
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
