import { villageKey, loadTown } from "./village-save.ts";
import { names, type Town } from "./fox.ts";
import { paintFox } from "./sprites.ts";
import { worlds } from "./world.ts";
import { dna } from "./ecology.ts";
import { postcardSky } from "./scenery.ts";
const keys = [
  "jump-infinity.best.1",
  "jump-infinity.v2",
  "ji3.profile",
  "ji4.options",
  "ji4.museum",
  "ji4.branches",
  villageKey,
];
export function backup(v: Town) {
  const values = Object.fromEntries(
    keys.map((k) => [
      k,
      k === villageKey ? JSON.stringify(v) : localStorage.getItem(k),
    ]),
  );
  return JSON.stringify({ app: "JUMP INFINITY", version: 5, values });
}
function validateArchive(raw: string): Record<string, string | null> {
  if (raw.length > 2000000) throw Error("容量超過");
  const a = JSON.parse(raw);
  if (a.app !== "JUMP INFINITY" || a.version !== 5 || !a.values)
    throw Error("形式");
  for (const key of keys) {
    const s = a.values[key];
    if (s === null) continue;
    if (typeof s !== "string") throw Error("値");
    const item = JSON.parse(s, (k, v) => {
      if (
        ["__proto__", "constructor", "prototype"].includes(k) ||
        /[<>&"']/.test(k) ||
        (typeof v === "string" && /[<>&"']/.test(v)) ||
        (typeof v === "number" && !Number.isFinite(v))
      )
        throw Error("形式");
      return v;
    });
    if (key === keys[0]) {
      if (!Number.isSafeInteger(item) || item < 0) throw Error("高度");
      continue;
    }
    if (!item || typeof item !== "object" || Array.isArray(item))
      throw Error("データ");
    if (key === keys[1] && (item.version !== 2 || !item.stars))
      throw Error("設定");
    if (
      key === "ji3.profile" &&
      (!Array.isArray(item.accuracy) ||
        !item.records ||
        !item.items ||
        !item.echoes)
    )
      throw Error("記録");
    if (
      key === "ji4.museum" &&
      Object.values(item).some(
        (m: any) =>
          !m ||
          !worlds[m.image] ||
          typeof m.at !== "string" ||
          !Array.isArray(m.notes),
      )
    )
      throw Error("図鑑");
  }
  const v = JSON.parse(a.values[villageKey]);
  if (v?.version !== 5 || !Array.isArray(v.joined) || !v.seen)
    throw Error("村");
  const check = loadTown(a.values[villageKey], {}, 0, 0, {});
  if (v.life && JSON.stringify(v.life) !== JSON.stringify(check.life))
    throw Error("履歴");
  return a.values;
}
export function restoreArchive(raw: string) {
  const values = validateArchive(raw);
  const before = keys.map((k) => localStorage.getItem(k));
  function put(k: string, s: string | null) {
    if (s === null) localStorage.removeItem(k);
    else localStorage.setItem(k, s);
  }
  try {
    for (const k of keys) put(k, values[k]);
    put(villageKey + ".previous", before.at(-1) ?? values[villageKey]);
  } catch (e) {
    keys.forEach((k, i) => put(k, before[i]));
    throw e;
  }
}
export function download(name: string, url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}
export function archivePanel(v: Town, body: HTMLElement) {
  body.insertAdjacentHTML(
    "beforeend",
    '<div class="archiveGuide"><b>このブラウザの記録</b><p>設定・記録・図鑑・村をまとめて保存します。画像・練習・リプレイは含みません。</p><button id="exportSave">バックアップ保存</button><p>端末の変更や復元の前に、保存先で <span style="white-space:nowrap">jump-village.json</span> を確認してください。</p><label><b>ファイルから復元</b><br>確認後に現在の記録を置き換えます。<input id="importSave" type="file" accept=".json,application/json"></label><output id="archiveNote" aria-live="polite"></output></div>',
  );
  const note = body.querySelector("output#archiveNote")!;
  body.querySelector<HTMLButtonElement>("#exportSave")!.onclick = () => {
    try {
      download(
        "jump-village.json",
        "data:application/json;charset=utf-8," + encodeURIComponent(backup(v)),
      );
      note.textContent = "保存先で jump-village.json を確認してください。";
    } catch {
      note.textContent =
        "保存できません。ブラウザの保存設定を確認してください。";
    }
  };
  const input = body.querySelector<HTMLInputElement>("#importSave")!;
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    input.disabled = true;
    note.textContent = "ファイルを確認中…";
    try {
      if (file.size > 4000000) throw Error();
      const raw = await file.text();
      if (!input.isConnected || body.closest("[hidden]")) return;
      const best = validateArchive(raw)[keys[0]];
      const height =
        best === null ? "未記録" : Number(best).toLocaleString("ja-JP") + " m";
      if (
        confirm(
          file.name +
            "\n最高高度　" +
            height +
            "\n今の記録・設定・村を置き換えて再起動しますか？",
        )
      ) {
        restoreArchive(raw);
        document.getElementById("town")!.hidden = true;
        location.reload();
      } else note.textContent = "復元を取り消しました。";
    } catch {
      note.textContent =
        "復元できません。形式・バージョン・空き容量を確認してください。";
    } finally {
      input.disabled = false;
    }
  };
}
export async function postcard(v: Town, map: HTMLCanvasElement, route = -1) {
  const r = v.routes[route],
    canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 1360;
  const c = canvas.getContext("2d")!;
  c.scale(2, 2);
  c.imageSmoothingEnabled = false;
  const id = Number(r?.steps.at(-1)?.key.split("/")[1]) || 0;
  if (r) {
    postcardSky(c, id);
    if (dna(r.seed, id) % 12 === 0) {
      c.fillStyle = "#e15dff30";
      c.fillRect(0, 0, 360, 680);
    }
    paintFox(c, r.hero ?? v.id, 6, 0.2, 180, 390, 8);
  } else c.drawImage(map, 0, 0);
  c.strokeStyle = "#fff5c6";
  c.lineWidth = 7;
  c.strokeRect(10, 10, 340, 660);
  c.fillStyle = "#171c49e6";
  c.fillRect(17, 545, 326, 112);
  c.fillStyle = "#ffda56";
  c.textAlign = "center";
  c.font = "900 20px system-ui";
  c.fillText(
    r ? worlds[id].name + "　" + names[r.hero ?? v.id] : "FOX VILLAGE",
    180,
    577,
  );
  const seed = r?.seed ?? v.routes[0]?.seed ?? 0;
  c.fillStyle = "white";
  c.font = "bold 14px monospace";
  c.fillText(
    (r?.at ?? new Date().toISOString()).slice(0, 10) +
      "   " +
      (r?.height ?? v.best) +
      " m   #" +
      seed,
    180,
    605,
  );
  c.fillText(
    r && dna(seed, id) % 12 === 0
      ? "✦ SKY DNA • 星雲色 ✦"
      : "J U M P   I N F I N I T Y",
    180,
    636,
  );
  download("sky-" + seed + ".png", canvas.toDataURL());
}
