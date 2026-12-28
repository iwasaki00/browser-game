import assert from "node:assert/strict";
import { loadTown, saveTown, readVillage } from "./src/village-save.ts";
import { longStudy, residents } from "./src/life.ts";
import { Mini } from "./src/mini.ts";
import { backup, restoreArchive } from "./src/archive.ts";

const map = new Map();
globalThis.localStorage = {
  setItem: (k, v) => map.set(k, v),
  removeItem: (k) => map.delete(k),
  getItem: (k) => map.get(k) ?? null,
};
const at = "2026-12-27T13:17:00Z";
const seen = Object.fromEntries(
  [
    "world/0",
    "world/1",
    "world/2",
    "world/3",
    "world/4",
    "world/5",
    "actor/0",
    "actor/1",
    "star/0",
    "island/2",
  ].map((k) => [k, at]),
);
const town = loadTown(
  JSON.stringify({
    version: 5,
    seen,
    best: 3300,
    rescued: [1, 2, 3, 4, 5],
    tank: Array(8).fill(at),
    plants: Array(11).fill(4),
  }),
  {},
  0,
  0,
  {},
);
const people = residents(town);
assert.equal(people.length, 8);
longStudy(town, 8, 100);
const mini = new Mini();
for (let i = 0; i < 60; i++) {
  mini.start(town, people);
  mini.tick(town, people, 20);
}
assert(saveTown(town));
const save = backup(town);
map.clear();
restoreArchive(save);
const loaded = loadTown(readVillage(), {}, 0, 0, {});
// JSON omits the optional seed on events with no related expedition.
assert.deepEqual(JSON.parse(JSON.stringify(town.life)), loaded.life);
assert.deepEqual(town.friend, loaded.friend);
const wrong = JSON.parse(save);
wrong.values["ji5.village"] = "{}";
const before = Array.from(map);
assert.throws(() => restoreArchive(JSON.stringify(wrong)));
assert.deepEqual(before, Array.from(map));
console.log(
  "round trip OK",
  Buffer.byteLength(save),
  loaded.life.events.length,
  loaded.life.issues.length,
  loaded.life.reports.length,
  loaded.life.prizes.length,
);
