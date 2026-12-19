import "./shell.css";
const info = document.createElement("aside");
info.id = "availability";
info.setAttribute("role", "status");
function notice(message: string) {
  info.dataset.ready = String(message === "オフライン利用可能");
  info.textContent = message;
  document.body.append(info);
}
function blocked() {
  document.body.replaceChildren();
  notice(
    "別のタブで編集中です。先に開いたタブを閉じてから再試行してください。",
  );
  const retry = document.createElement("button");
  retry.textContent = "再試行";
  retry.onclick = () => location.reload();
  info.append(retry);
}
async function launch() {
  document.body.style.visibility = "hidden";
  try {
    if (new URLSearchParams(location.search).has("lab"))
      await import("./main.ts");
    else await import("./player.ts");
  } finally {
    document.body.style.visibility = "";
  }
  if (
    !import.meta.env.PROD ||
    !("serviceWorker" in navigator) ||
    !isSecureContext
  ) {
    notice("オンライン版 ・ オフライン利用にはHTTPSまたはlocalhostが必要です");
    return;
  }
  notice("初回は通信が必要です。オフライン準備中…");
  try {
    const reg = await navigator.serviceWorker.register("./sw.js", {
      scope: "./",
      updateViaCache: "none",
    });
    function status() {
      if (reg.waiting && reg.active) {
        notice(
          "更新があります。ホームに戻って保存を確認し、全タブを閉じて開き直してください。",
        );
        return;
      }
      if (reg.active?.state === "activated") reg.active.postMessage("check");
    }
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (!reg.waiting && e.data?.type === "availability")
        notice(
          e.data.ready
            ? "オフライン利用可能"
            : "準備未完了 ・ 通信環境をご確認ください",
        );
    });
    function watch() {
      const sw = reg.installing;
      sw?.addEventListener("statechange", () => {
        if (sw.state === "redundant")
          notice("更新を取得できません。次回オンライン時に再試行します");
        else status();
      });
    }
    reg.addEventListener("updatefound", watch);
    watch();
    status();
    navigator.serviceWorker.ready.then(status);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        status();
        reg.update().catch(() => {});
      }
    });
  } catch {
    notice("オフライン準備未完了 ・ オンラインでご利用ください");
  }
}
const mutex = "shape-bank-040-edit";
addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
if (navigator.locks) {
  navigator.locks
    .request(mutex, { ifAvailable: true }, async (lock) => {
      if (!lock) return blocked();
      await launch();
      await new Promise<void>((resolve) =>
        addEventListener("pagehide", () => resolve(), { once: true }),
      );
    })
    .catch(() => notice("起動に失敗しました。再読み込みしてください。"));
} else {
  // Legacy browsers: check for an existing tab before loading any game code.
  const channel =
    typeof BroadcastChannel === "function" ? new BroadcastChannel(mutex) : null;
  if (!channel) void launch();
  else {
    let busy = false,
      active = false;
    const id = Math.random();
    channel.onmessage = (e) => {
      if (e.data === "busy" && !active) busy = true;
      if (typeof e.data === "number" && (active || id < e.data))
        channel.postMessage("busy");
    };
    channel.postMessage(id);
    setTimeout(() => {
      if (busy) {
        channel.close();
        blocked();
      } else {
        active = true;
        void launch();
      }
    }, 300);
  }
}
