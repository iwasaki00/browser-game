const revision='cbaead0f3d0be92cdcdc', files={"assets/forgeWorker-O_biA4tY.js":"1d1a581ba655da746d4c8f59afa88ec683ee8eebbd919917ff6c638487aa1d7d","assets/guideWorker-DPmRy_oS.js":"4d2245ea1aeebf72c301aed50d8958cec245156b83221baa4c4ade8dee7f9246","assets/index-BRtnaJGX.js":"e9f2fb22095370391cec7b263f0087e76949b7beb5366afde81252324b89933b","assets/index-Cb4AiMaz.css":"d8629fa28af50e136b04b3247f5f56f58ab8273a738a74e9a8d37b0e6a92efc1","assets/infinite-S4VHX-su.js":"c5ad5db6bb183f52cd4affb80d2e751441a464d4715e57771460687c943e81c7","assets/main-CiVTkgq0.js":"2d635a52a5bea1e6ce89a1304d0d4f46fb6581f1c9a7628137ec248f442177b1","assets/main-DYdG20W7.css":"df15ff63b2d0a4590456c789e8303430bce2df8ded7fabc9edecbc9ef94bdf0b","assets/player-B657YKLx.js":"3a7f531214ea316c32ea87538da7e62524d9bedafd36ba4b4ca3e98d7f1da500","assets/player-Z-gDdRuP.css":"58eaa2531dbbc0722a10bd8be0663d71198ea1ceb4d8aeeb91f10e4aea2b96c8","assets/screen-BO6TQlJf.json":"8a5e417d3f876d47c049566c5b59786fdccff1be93055f5656df1e455f8bf793","assets/structureWorker-CCuMx4vt.js":"fd053e5a1c65bf7d0270f0eb2d2d2606f275516bc2e65c188d60eb4188582eb7","assets/study-DlN0Pz_o.json":"c67816bc58d92d61f583c6284b2c8d973bd8571710d775e0a1b2b47ec88e02d5","assets/visual-Bl7fN5Mc.js":"e3bab1b63a9e357b51245b3e91136e7bdfb6ac446f49d361885dc0f01002209b","assets/worker-O1rGlEVO.js":"bc3879778ae548cad971ab531101a311b307fd63c713e125ef5ef689ee4edfef","glass-180.png":"d4817339d5fdb88fbd2bc6614d762738822812c019a609d4afa0bb99bcc6809b","glass-192.png":"b75bccb24f33e52b03fcce7d486b1bd53251d162672c804871cda980697d28cd","glass-512.png":"6377dd46fe75339fdb9014dfe65dc1cf9266da0504bf20a5320fbfbd15524fc9","index.html":"d87b0e46fa540854201468d051e8f8cccc3a1ce3acd09c75c6a21d6730170682","lessons.json":"503f0c7b1757dd5e7e125de4142d93d1de4d2b4f5d4e251ff8e4dd64a722d7fd","manifest.webmanifest":"f56797bb40141ef0684021e8a03a235925eb70610721912a642a300843726049","ranks.json":"e266c31631fdb5eda07ce5372b9d0e05a5e2eaa14c62ed9bf014c963082d346e","set.json":"87c102a7b49663b61d729e7a93e81191e0650eff96af9cee6662c401f4fdd17a"};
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
