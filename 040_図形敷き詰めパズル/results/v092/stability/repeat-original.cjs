const fs = require("fs"),
  spawn = require("child_process").spawnSync,
  root = "results/v092/stability/",
  runs = [];
if (fs.existsSync(root + "repeat.json"))
  throw Error("Use a clean output directory");
if (
  fs.readFileSync("extra.mjs", "utf8") !==
  fs.readFileSync(root + "extra-original.txt", "utf8")
)
  throw Error("Run with original extra.mjs");
for (let i = 1; i <= 30; i++) {
  let t = Date.now(),
    r = spawn(process.execPath, ["extra.mjs"], {
      encoding: "utf8",
      maxBuffer: 20000000,
    });
  runs.push({
    i,
    ms: Date.now() - t,
    exit: r.status,
    out: r.stdout,
    error: r.stderr,
  });
  fs.writeFileSync(root + "repeat.json", JSON.stringify(runs, null, 2));
  console.log(i, r.status, Date.now() - t);
}
process.exitCode = +runs.some((r) => r.exit !== 0);
