import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  existsSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { enumerate } from "./src/geometry.ts";
import { trial } from "./src/stats.ts";
const dir = "results/v3";
mkdirSync(dir, { recursive: true });
const src = readFileSync("results/screen.json", "utf8"),
  { data, settings } = JSON.parse(src);
const lib = enumerate().slice(3).flat();
const path = dir + "/audit.ndjson",
  signature = JSON.stringify({
    protocol: 1,
    source: createHash("sha256").update(src).digest("hex"),
  });
if (!existsSync(path)) writeFileSync(path, signature + "\n");
const { createInterface } = await import("node:readline");
const { createReadStream } = await import("node:fs");
const done = new Set(),
  seen = new Map(),
  accepted = new Set(),
  totals = {};
function collect(key, rows) {
  if (done.has(key)) throw Error("duplicate group");
  done.add(key);
  const { stage, mode, unique, solved } = data[done.size - 1];
  if (data[done.size - 1].key !== key) throw Error("group order");
  const t = (totals[stage] ??= {
    n: 0,
    within: 0,
    crossMode: 0,
    crossStage: 0,
    repeat: 0,
    accepted: 0,
    changedGroups: 0,
  });
  let u = 0,
    s = 0;
  for (const [hash, status, logic, l4, eligible] of rows) {
    t.n++;
    const complete = logic.startsWith("SOLVED");
    u += Number(status === "UNIQUE");
    s += Number(complete);
    const pair = status + "_" + logic;
    t[pair] = (t[pair] || 0) + 1;
    if (l4) t["L4_" + pair] = (t["L4_" + pair] || 0) + 1;
    if (!hash) continue;
    const last = seen.get(hash) ?? new Set();
    if (last.size) t.repeat++;
    if (last.has(stage + mode)) t.within++;
    if ([...last].some((k) => k.slice(1) !== mode)) t.crossMode++;
    if ([...last].some((k) => Number(k[0]) !== stage)) t.crossStage++;
    last.add(stage + mode);
    seen.set(hash, last);
    if (eligible && !accepted.has(hash)) {
      t.accepted++;
      accepted.add(hash);
    }
  }
  if (u !== unique || s !== solved) t.changedGroups++;
}
let first = true;
for await (const line of createInterface({ input: createReadStream(path) })) {
  if (first) {
    if (line !== signature) throw Error("settings mismatch");
    first = false;
    continue;
  }
  const { key, rows } = JSON.parse(line);
  collect(key, rows);
}
for (const { key, mode, id, n, from } of data) {
  if (done.has(key)) continue;
  const rows = [];
  for (let seed = from; seed < from + n; seed++) {
    const a = trial({
      ...settings.defaults,
      shape: lib[id - 1],
      mode,
      seed,
      unique: false,
      attempts: 1,
    });
    rows.push([
      a.hash ? createHash("sha256").update(a.hash).digest("base64url") : "",
      a.status,
      a.logical,
      a.L4,
      a.eligible,
    ]);
  }
  appendFileSync(path, JSON.stringify({ key, rows }) + "\n");
  collect(key, rows);
  if (done.size % 50 === 0) console.log(done.size);
}
const result = {
  totals,
  distinct: seen.size,
  accepted: accepted.size,
  rssMB: process.memoryUsage.rss() / 1048576,
};
writeFileSync(dir + "/audit.json", JSON.stringify(result, null, 2));
console.log(result);
