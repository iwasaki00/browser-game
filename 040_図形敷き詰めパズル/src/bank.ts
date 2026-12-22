import { verifyDual } from "./dualPlay.ts";
import { loadArt, merge, type Art } from "./progress.ts";
import { asset, states, type Asset } from "./asset.ts";

import { validate } from "./asset.ts";
let db: IDBDatabase;
let pending: Promise<void> | undefined;
export function init() {
  return (pending ??= open().catch((e) => {
    pending = undefined;
    throw e;
  }));
}
async function open() {
  db = await new Promise<IDBDatabase>((ok, no) => {
    const req = indexedDB.open("shape-bank", 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore("bank", { keyPath: "key" });
      for (const k of ["created", "grade", "quality.score"])
        s.createIndex(k, k);
      req.result.createObjectStore("meta");
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
  for (const [marker, url, offset] of [
    ["set4", "set.json", 0],
    ["mini93", "mini.json", 130],
    ["dual95", "dual95.json", 200],
  ] as const) {
    const ready = await new Promise((ok, no) => {
      const req = db.transaction("meta").objectStore("meta").get(marker);
      req.onsuccess = () => ok(req.result);
      req.onerror = () => no(req.error);
    });
    if (ready) continue;
    const data: Entry[] = await (await fetch("./" + url)).json();
    await new Promise<void>((ok, no) => {
      const tx = db.transaction(["bank", "meta"], "readwrite"),
        s = tx.objectStore("bank");
      const keys = s.getAllKeys();
      keys.onsuccess = () => {
        const existing = new Set(keys.result);
        data.forEach((a, i) => {
          if (!existing.has(a.key)) {
            s.add({ ...a, number: offset + i + 1 });
            return;
          }
          if (!offset) return;
          const r = s.get(a.key);
          r.onsuccess = () => {
            const old: Entry | undefined = r.result;
            if (old && !old.number)
              s.put({
                ...old,
                number: offset + i + 1,
                sets: [...new Set([...old.sets, ...a.sets])],
              });
          };
        });
        tx.objectStore("meta").put(true, marker);
      };
      tx.oncomplete = () => ok();
      tx.onabort = () => no(tx.error);
    });
  }
}
export type Entry = Asset & {
  dual?: import("./dual.ts").Dual;
  number?: number;
  art?: Art;
};
export function change(
  key: string,
  edit: (a: Entry | undefined) => Entry | undefined,
) {
  return new Promise<boolean>((ok, no) => {
    const tx = db.transaction("bank", "readwrite"),
      s = tx.objectStore("bank"),
      req = s.get(key);
    let wrote = false;
    let issue: unknown;
    req.onsuccess = () => {
      try {
        const b = edit(req.result);
        if (b) {
          s.put(b);
          wrote = true;
        }
      } catch (e) {
        issue = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => ok(wrote);
    tx.onabort = () => {
      const cause = issue ?? tx.error;
      no(
        cause instanceof DOMException && cause.name === "QuotaExceededError"
          ? Error(
              "容量不足・データをバックアップして空き容量を確保してください",
            )
          : (cause ?? Error("保存失敗・空き容量を確認してください")),
      );
    };
  });
}
export const insert = (a: Entry) => change(a.key, (b) => (b ? undefined : a));
export const update = (a: Entry, fields: Partial<Entry>) =>
  change(a.key, (b) => (b ? { ...b, ...fields } : undefined));
export function scan(visit: (a: Entry) => void, order = "created") {
  return new Promise<void>((ok, no) => {
    const tx = db.transaction("bank"),
      r = tx
        .objectStore("bank")
        .index(order)
        .openCursor(null, order === "quality.score" ? "prev" : "next");
    r.onsuccess = () => {
      const c = r.result;
      if (c) {
        visit(c.value);
        c.continue();
      }
    };
    tx.oncomplete = () => ok();
    tx.onabort = () => no(tx.error);
  });
}
export async function backup() {
  const chunks: Blob[] = [];
  let lines: string[] = [];
  await scan((a) => {
    lines.push(JSON.stringify(a) + "\n");
    if (lines.length >= 100) {
      chunks.push(new Blob(lines));
      lines = [];
    }
  });
  return new Blob([...chunks, ...lines], { type: "application/x-ndjson" });
}
export function migrate(raw: any) {
  const a = raw.problem ?? raw;
  if (a.format != null && ![1, 2, 3, 4, 5].includes(a.format))
    throw Error("未知形式");
  if (a.format !== 5) validate(a);
  const mode = String(a.mode ?? a.config?.mode ?? "IMPORT").slice(0, 40),
    seed = Number(a.seed ?? a.config?.seed) || 0;
  const b: Entry = a.format === 5 ? verifyDual(a) : asset(a, mode, seed);
  if ([4, 5].includes(a.format) && a.key === b.key) {
    for (const k of ["plays", "clears", "number"] as const)
      if (Number.isSafeInteger(a[k]) && a[k] >= 0) b[k] = a[k];
    if (Array.isArray(a.sets)) b.sets = a.sets.map(String);
    if (Array.isArray(a.human)) b.human = a.human.slice(-100);
    if (typeof a.created === "string") b.created = a.created;
    loadArt(b, a.art);
    if (
      a.art &&
      (!b.art ||
        b.art.runs.length !== a.art.runs.length ||
        b.art.days.length !== a.art.days.length)
    )
      throw Error("作品の破損");
    b.favorite = a.favorite === true;
    b.legacyHash = String(a.legacyHash ?? "");
    if (
      states.includes(a.state) &&
      (b.state === "VERIFIED" ||
        (a.state !== "APPROVED" && a.state !== "VERIFIED"))
    )
      b.state = a.state;
  }
  return b;
}
export async function restore(
  file: Blob,
  progress = (n: number) => true,
  combine = false,
) {
  if (combine) return atomicRestore(file, progress);
  if (file.size < 16 * 1024 * 1024) {
    const raw = await file.text();
    try {
      const a = JSON.parse(raw);
      file = new Blob([JSON.stringify(a)]);
    } catch {
      /* JSONL */
    }
  }
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let pending = "",
    n = 0,
    added = 0,
    invalid = 0,
    duplicates = 0;
  async function line(s: string) {
    if (!s.trim()) return;
    let raw;
    try {
      raw = JSON.parse(s);
    } catch {
      invalid++;
      return;
    }
    for (const a of Array.isArray(raw) ? raw : [raw]) {
      if (!progress(++n)) return false;
      let b;
      try {
        b = migrate(a);
      } catch {
        invalid++;
        continue;
      }
      if (await insert(b)) added++;
      else {
        duplicates++;
      }
    }
  }
  while (true) {
    const { value, done } = await reader.read();
    pending += value ?? "";
    const lines = pending.split("\n");
    pending = lines.pop()!;
    for (const s of lines)
      if ((await line(s)) === false) {
        await reader.cancel();
        return { added, duplicates, invalid, stopped: true };
      }
    if (done) {
      await line(pending);
      break;
    }
  }
  return { added, duplicates, invalid };
}

async function atomicRestore(file: Blob, progress: (n: number) => boolean) {
  const raw = await file.text();
  let entries: unknown[];
  try {
    const obj = JSON.parse(raw);
    entries = Array.isArray(obj) ? obj : [obj];
  } catch {
    entries = raw
      .split("\n")
      .filter((s) => s.trim())
      .map((s) => {
        try {
          return JSON.parse(s);
        } catch {
          return null;
        }
      });
  }
  const pending: Entry[] = [];
  let invalid = 0;
  for (const [i, entry] of entries.entries()) {
    if (!progress(i + 1))
      return { added: 0, duplicates: 0, invalid, stopped: true };
    try {
      const a = ((entry as { problem?: Entry }).problem ?? entry) as Entry;
      const b = migrate(a);
      if (
        [4, 5].includes(a.format) &&
        (a.key !== b.key ||
          a.id !== b.id ||
          !Array.isArray(a.human) ||
          !Array.isArray(a.sets) ||
          a.human.some((h) => !h || typeof h !== "object") ||
          (a.number != null &&
            (!Number.isSafeInteger(a.number) || a.number < 1)) ||
          !Number.isSafeInteger(a.plays) ||
          a.plays < 0 ||
          !Number.isSafeInteger(a.clears) ||
          a.clears < 0 ||
          typeof a.favorite !== "boolean")
      )
        throw Error("不正な記録");
      pending.push(b);
    } catch {
      invalid++;
    }
    if (i % 15 === 14) await new Promise((r) => setTimeout(r, 0));
  }
  if (invalid || !pending.length)
    return { added: 0, duplicates: 0, invalid: invalid || 1 };
  return new Promise<{
    added: number;
    duplicates: number;
    invalid: number;
    stopped?: boolean;
  }>((ok, no) => {
    const tx = db.transaction("bank", "readwrite"),
      s = tx.objectStore("bank");
    let added = 0,
      duplicates = 0;
    const next = () => {
      const b = pending[added + duplicates];
      if (!b) return;
      const r = s.get(b.key);
      r.onsuccess = () => {
        const old = r.result;
        if (old) duplicates++;
        else added++;
        s.put(old ? merge(old, b) : b);
        next();
      };
    };
    tx.oncomplete = () => ok({ added, duplicates, invalid: 0 });
    tx.onabort = () => no(tx.error ?? Error("復元中止"));
    try {
      next();
    } catch (e) {
      tx.abort();
      no(e);
    }
  });
}
export function knownKeys() {
  return new Promise<IDBValidKey[]>((ok, no) => {
    const r = db
      .transaction("bank")
      .objectStore("bank")
      .getAllKeys(undefined, 5000);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
