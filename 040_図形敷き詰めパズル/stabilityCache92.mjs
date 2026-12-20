import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
const root = "results/v092/stability/";
const { p, reference } = JSON.parse(fs.readFileSync(root + "logic.json"));
const digest = createHash("sha256")
  .update(JSON.stringify(reference))
  .digest("hex");
const cache = fs.mkdtempSync(path.join(os.tmpdir(), "sb040-logic-cache-"));
const result = [];
for (const mode of ["disabled", "empty", "primed", "disabled"]) {
  const env = { ...process.env, NODE_COMPILE_CACHE: cache };
  if (mode === "disabled") env.NODE_DISABLE_COMPILE_CACHE = "1";
  else delete env.NODE_DISABLE_COMPILE_CACHE;
  const code = `
const {logical}=require('./src/logic.ts')
const {generate,defaults,expose}=require('./src/generator.ts')
const {analyse}=require('./src/quality.ts')
const {createHash}=require('node:crypto')
const {getCompileCacheDir}=require('node:module')
const results=[]
const target=${JSON.stringify(p)}
for(const seed of [4,56,79]){
 const a=generate({...defaults,seed,shape:target.shape,count:6,unique:false}).problem
 const pub=expose(a)
 const l=analyse(a)
 const direct=logical(pub)
 for(const r of [l,direct])results.push({seed,n:r.steps.length,status:r.status,ms:r.ms,digest:createHash('sha256').update(JSON.stringify(r.steps)).digest('hex')})
}
console.log(JSON.stringify({cacheActive:!!getCompileCacheDir(),results}))`;
  const proc = spawnSync(process.execPath, ["-e", code], {
    env,
    encoding: "utf8",
  });
  assert.equal(proc.status, 0, proc.stderr);
  const data = JSON.parse(proc.stdout);
  assert.equal(data.cacheActive, mode !== "disabled");
  assert(
    data.results.every((r) => r.digest === digest && r.status === "STALLED"),
  );
  result.push({ mode, ...data });
}
fs.writeFileSync(root + "cache.json", JSON.stringify(result, null, 2));
console.log(result.map((r) => [r.mode, r.cacheActive, r.results.length]));
