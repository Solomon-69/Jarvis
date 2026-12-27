// node bench/night/all.mjs <name> '<ways as for run.mjs>' [rounds]: all 30 requests, in three parts at the same time, then the table.
import { spawn, spawnSync } from "node:child_process"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), [name, ways, rounds = "1"] = process.argv.slice(2);
const PARTS = { A: "dark,capital,note,timer,sum,trip-clash,tidy-desktop,invoice-total,week-check,recipe-list,meeting-write-up,free-slot,movie-mode,birthday,find-file,photos-rename,nothing-there", B: "hotels,train,rota,budget,museum,sides", C: "laptops,letter,form,plants,meet,recipe,trip" };
await Promise.all(Object.entries(PARTS).map(([p, ids]) => new Promise((ok) => {
  const c = spawn(process.execPath, [join(here, "run.mjs"), `${name}-${p}`, ways, rounds, ids], { stdio: ["ignore", "ignore", "inherit"] });
  const late = setTimeout(() => c.kill(), 540_000 * Number(rounds)); c.on("close", () => { clearTimeout(late); ok(); });
})));
console.log(spawnSync(process.execPath, [join(here, "table.mjs"), `${name}-`], { encoding: "utf8" }).stdout);
