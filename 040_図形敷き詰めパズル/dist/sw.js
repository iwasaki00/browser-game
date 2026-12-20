const revision='359044ab71002c8fac75', files={"assets/forgeWorker-CtXksKKJ.js":"3ac386d8d0d13dd7840b0a6930c4dfc534a3e75267f4f329a69cf11c87926bd9","assets/guideWorker-DPmRy_oS.js":"4d2245ea1aeebf72c301aed50d8958cec245156b83221baa4c4ade8dee7f9246","assets/index-Cb4AiMaz.css":"d8629fa28af50e136b04b3247f5f56f58ab8273a738a74e9a8d37b0e6a92efc1","assets/index-DCXN4Nw6.js":"678e41303a01b1e14c43758059390032089dec471dd528ae08ac9d6a073dd661","assets/infinite-D2bLw0jd.js":"e8823768ba826d42f333b13b97e5f8ba31d4eaaa4ffe9093f930f6a309c2caa7","assets/main-DYdG20W7.css":"df15ff63b2d0a4590456c789e8303430bce2df8ded7fabc9edecbc9ef94bdf0b","assets/main-Dgor3PYw.js":"799624c09a82598c3f518c82ba25683b432ca9b0cc23da3b9838bd769dc78d34","assets/player-B22BZrE2.css":"dc2811a695eaece0c227d7f4b60f5ff119f36ea623de4c7811a3f710ef7cc766","assets/player-WxZaVl9C.js":"304fab8b819f0aae146a3a81edf93c6850533001938f5342be8f3c049ee914f8","assets/screen-BO6TQlJf.json":"8a5e417d3f876d47c049566c5b59786fdccff1be93055f5656df1e455f8bf793","assets/structureWorker-DOJrrt3G.js":"353656ce7f99fc16c8be77b075a31c4dfb7f8f0a7fdb9e149f753976405ed682","assets/study-DlN0Pz_o.json":"c67816bc58d92d61f583c6284b2c8d973bd8571710d775e0a1b2b47ec88e02d5","assets/visual-y2mDpCw6.js":"f232f7b75f4671f2ae34bca4371d8f81995a90f7acb7fbce58ef4cfcc67aa7df","assets/worker-O1rGlEVO.js":"bc3879778ae548cad971ab531101a311b307fd63c713e125ef5ef689ee4edfef","glass-180.png":"d4817339d5fdb88fbd2bc6614d762738822812c019a609d4afa0bb99bcc6809b","glass-192.png":"b75bccb24f33e52b03fcce7d486b1bd53251d162672c804871cda980697d28cd","glass-512.png":"6377dd46fe75339fdb9014dfe65dc1cf9266da0504bf20a5320fbfbd15524fc9","index.html":"c1d472ab9702536e91759ed205ce416a29d31e5f647c2223aa7f1a12d2e8c11f","lessons.json":"503f0c7b1757dd5e7e125de4142d93d1de4d2b4f5d4e251ff8e4dd64a722d7fd","manifest.webmanifest":"f56797bb40141ef0684021e8a03a235925eb70610721912a642a300843726049","ranks.json":"e266c31631fdb5eda07ce5372b9d0e05a5e2eaa14c62ed9bf014c963082d346e","set.json":"87c102a7b49663b61d729e7a93e81191e0650eff96af9cee6662c401f4fdd17a"};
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
