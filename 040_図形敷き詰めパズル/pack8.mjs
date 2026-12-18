import fs from "node:fs";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
// Original cut-glass polyomino. Encode the three launch icons without a graphics dependency.
function word(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
function chunk(tag, body) {
  const bytes = Buffer.concat([Buffer.from(tag), body]);
  let r = -1;
  for (const v of bytes) {
    r ^= v;
    for (let i = 0; i < 8; i++) r = (r >>> 1) ^ (r & 1 ? 0xedb88320 : 0);
  }
  return Buffer.concat([word(body.length), bytes, word(~r)]);
}
for (const n of [180, 192, 512]) {
  const raw = Buffer.alloc((3 * n + 1) * n);
  const colors = [0x0a1929, 0x40d7c6, 0x78adfc, 0xffc660, 0xf28099, 0xa58af6];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n - 0.158) * 4.4,
        v = (y / n - 0.158) * 4.4,
        i = Math.floor(u),
        j = Math.floor(v),
        a = u - i,
        b = v - j;
      const id =
        [
          [0, 1, 0],
          [2, 3, 4],
          [0, 5, 4],
        ][j]?.[i] ?? 0;
      const lit = id && a > 0.027 && b > 0.027 && a < 0.973 && b < 0.973;
      const rgb = colors[lit ? id : 0],
        factor = lit ? (a + b < 1 ? 1.1 : 0.82) + (a < b ? 0.09 : 0) : 1;
      for (let k = 0; k < 3; k++)
        raw[y * (3 * n + 1) + 1 + 3 * x + k] = Math.min(
          255,
          ((rgb >>> (16 - 8 * k)) & 255) * factor,
        );
    }
  fs.writeFileSync(
    "dist/glass-" + n + ".png",
    Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      chunk(
        "IHDR",
        Buffer.concat([word(n), word(n), Buffer.from([8, 2, 0, 0, 0])]),
      ),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
const hash = (b) => createHash("sha256").update(b).digest("hex");
const list = fs
  .readdirSync("dist", { recursive: true })
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => f !== "sw.js" && fs.statSync("dist/" + f).isFile())
  .sort();
const manifest = JSON.stringify(
  Object.fromEntries(list.map((f) => [f, hash(fs.readFileSync("dist/" + f))])),
);
const sw = fs.readFileSync("offline8.js", "utf8");
fs.writeFileSync(
  "dist/sw.js",
  "const revision='" +
    hash(sw + manifest).slice(0, 20) +
    "', files=" +
    manifest +
    ";\n" +
    sw,
);
console.log("040 offline assets", list.length);
