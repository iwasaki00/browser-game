const revision='755f71ab840710612dcb', files={"assets/forgeWorker-Dqx3fCBS.js":"fa0093925e8392de37fe931128d598fdcd5fca0bcfebbadd9131772d439e65c4","assets/guideWorker-dgaubcNG.js":"77c2dbea1c3bc8ff9efcef7d4be07c499c1659fe662793b2c0c834f3a0404808","assets/index-BgVV1Tc-.js":"241417e02b846ca8608a1565c980d349baaef01180e0803e66d8d15da2c37ab5","assets/index-Cb4AiMaz.css":"d8629fa28af50e136b04b3247f5f56f58ab8273a738a74e9a8d37b0e6a92efc1","assets/infinite-CAh-gatM.js":"7b1cd0a1f420ba6e28a8e94b2e3c18053c535fc80caed72777b17b660044a6e4","assets/main-DYdG20W7.css":"df15ff63b2d0a4590456c789e8303430bce2df8ded7fabc9edecbc9ef94bdf0b","assets/main-FX6AYy6B.js":"c3c509e7e0e3a5a6425331152c7cadd68d60b165657f43f67e3d313ffc4c2e9e","assets/player-C7QA0-wz.css":"c13ef093f6556466e6e3815f7961b3d93c083a99a6d9b939cfc5cc8f15a36947","assets/player-DGmWUzkj.js":"28d8fda7407821a34de56d49ba71bccf617f65c930a840e69c744bb33f08c3da","assets/screen-BO6TQlJf.json":"8a5e417d3f876d47c049566c5b59786fdccff1be93055f5656df1e455f8bf793","assets/structureWorker-Ch3QfLAw.js":"bb8d2bc2713937b0a3ea2a854a8cb9d4fee05e534e7aca398408299586858e83","assets/study-DlN0Pz_o.json":"c67816bc58d92d61f583c6284b2c8d973bd8571710d775e0a1b2b47ec88e02d5","assets/visual-MjqJuo8i.js":"ed4654ad022915885b677e693be5822b3be3aa7d9c511689b5642a6e547ca18b","assets/worker-O1rGlEVO.js":"bc3879778ae548cad971ab531101a311b307fd63c713e125ef5ef689ee4edfef","glass-180.png":"d4817339d5fdb88fbd2bc6614d762738822812c019a609d4afa0bb99bcc6809b","glass-192.png":"b75bccb24f33e52b03fcce7d486b1bd53251d162672c804871cda980697d28cd","glass-512.png":"6377dd46fe75339fdb9014dfe65dc1cf9266da0504bf20a5320fbfbd15524fc9","index.html":"86946d50cb99e63361bac241ee921767e1cd240c2ee344dcd7e15cd243f4cac3","lessons.json":"503f0c7b1757dd5e7e125de4142d93d1de4d2b4f5d4e251ff8e4dd64a722d7fd","manifest.webmanifest":"f56797bb40141ef0684021e8a03a235925eb70610721912a642a300843726049","ranks.json":"e266c31631fdb5eda07ce5372b9d0e05a5e2eaa14c62ed9bf014c963082d346e","set.json":"87c102a7b49663b61d729e7a93e81191e0650eff96af9cee6662c401f4fdd17a"};
const root = self.registration.scope;
const prefix = "shape-bank-040:" + root + ":";
const version = prefix + revision;
const paths = Object.keys(files).map((f) => new URL(f, root).href);
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      try {
        for (const [file, hash] of Object.entries(files)) {
          const url = new URL(file, root);
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) throw Error(file);
          const digest = await crypto.subtle.digest(
            "SHA-256",
            await response.clone().arrayBuffer(),
          );
          if (
            Array.from(new Uint8Array(digest), (n) =>
              n.toString(16).padStart(2, "0"),
            ).join("") !== hash
          )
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
        const cache = await caches.open(version),
          stored = new Set((await cache.keys()).map((r) => r.url));
        e.source?.postMessage({
          type: "availability",
          ready: paths.every((u) => stored.has(u)),
        });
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
      const cached = await (await caches.open(version)).match(url);
      if (cached) return cached;
      const response = await fetch(url, { cache: "no-store" });
      const digest = await crypto.subtle.digest(
        "SHA-256",
        await response.clone().arrayBuffer(),
      );
      if (
        !response.ok ||
        Array.from(new Uint8Array(digest), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join("") !== files[url.slice(root.length)]
      )
        return Response.error();
      await (await caches.open(version)).put(url, response.clone());
      return response;
    })(),
  );
});
