#!/usr/bin/env node
// pack.mjs "Summer 1" [--drives 40] [--write yes]: every known plan of each leg, driven as Safari hands on the keys (each one with the next picture, 0 to 2 ms
// more, the pictures anywhere), and the best four of each leg put together for the app, with the speed they should show. Without --write only the table.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { drive } from "../../src/games/racing/drive.js";
import { openTrack } from "../../src/games/racing/polytrack/physics.js";
import { load, slug, study } from "../../src/games/racing/polytrack/study.js";
import { dice } from "../../src/games/racing/schedule.js";

const PICTURE = 1000 / 60, HANDLER_MS = 2, RESET_MS = 60, BEST = 4, AGAIN_MS = 900; // from a crash to the next drive
const name = process.argv[2], arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, drives = Number(arg("drives", 40));
const dir = await study([name]), track = load(dir, name), car = await openTrack(dir, track), ship = new URL(`../../src/games/racing/plans/polytrack-${slug(name)}.json`, import.meta.url);
const legsOf = (d) => (Array.isArray(d) ? [d] : [d.legs, ...(d.others ? [d.others] : [])]).flatMap((l) => l.map((x, i) => [i, x]).flatMap(([i, x]) => [x].flat().map((y) => [i, y])));
const found = readdirSync(join(dir, "plans")).filter((f) => f.startsWith(`${slug(name)}.`) || f.startsWith(`${slug(name)}-`)).map((f) => [f, JSON.parse(readFileSync(join(dir, "plans", f), "utf8"))]);
try { found.unshift(["app", JSON.parse(readFileSync(ship, "utf8"))]); } catch { /* the first plan of this track */ }
const safari = (plan, d, begin) => { const at = d() * PICTURE, out = {}; for (const [k, l] of Object.entries(plan)) { let last = -1; out[k] = l.map((t) => (last = Math.max(last + 1, Math.round(Math.ceil((t - at) / PICTURE) * PICTURE + at + d() * HANDLER_MS + (begin ? 0 : 0))))); } return out; };
let memory = car.save(); const legs = [], others = [], last = Math.max(...found.flatMap(([, d]) => legsOf(d).map(([i]) => i)));
for (let i = 0; i <= last; i++) {
  const seen = new Set(), rows = [];
  for (const [file, d] of found) for (const [k, l] of legsOf(d)) {
    const sign = JSON.stringify(l?.plan); if (k !== i || !l?.plan || seen.has(sign)) continue; seen.add(sign);
    const goal = i < last ? i + 1 : null, end = l.end ?? Math.max(...l.ends) + 240, r = dice(41), took = [], expect = []; let lostMs = 0;
    const go = (plan, look) => { let there = null; const e = drive(car, plan, { from: memory, limit: end + (goal === null ? 1500 : 300), every: 10, look: (s, ms) => { look?.(s, ms); if (goal !== null && s.checkpoint >= goal) { there ??= ms; return false; } return true; } }); return goal === null ? e.finish !== null && e.at : there; };
    for (let n = 0; n < drives; n++) { const ms = go(safari(l.plan, r)); if (ms) took.push(ms); else lostMs += end * 0.6 + AGAIN_MS; }
    go(l.plan, (s, ms) => { if (ms % 100 === 0) expect.push([ms, Math.round(Math.abs(s.kmh))]); });
    const mean = took.reduce((a, b) => a + b, 0) / took.length; rows.push({ file, l: { plan: l.plan, end, checkpoint: goal, expect }, rate: took.length / drives, mean, cost: took.length ? mean + lostMs / took.length : Infinity });
  }
  rows.sort((a, b) => a.cost - b.cost); console.log(`leg ${i + 1}`); for (const x of rows) console.log(`  ${x.file.padEnd(30)} arrives ${Math.round(x.rate * 100)} %, ${(x.mean / 1000).toFixed(2)} s, with the lost drives ${(x.cost / 1000).toFixed(2)} s`);
  legs.push(rows[0]?.l); others.push(rows.slice(1, BEST).filter((x) => x.rate > 0).map((x) => x.l)); if (!rows[0] || i === last) break;
  for (let n = 0; ; n++) { if (n > 200) throw new Error(`leg ${i + 1}: no drive arrives`); const plan = safari(rows[0].l.plan, dice(n)); drive(car, plan, { from: memory, limit: rows[0].l.end }); const there = car.state().checkpoint >= i + 1; for (let k = 0; k < RESET_MS; k++) car.step({ reset: true }); if (!car.grown() && there) break; }
  memory = car.save(); // the whole memory: small copies miss what a later drive touches
}
if (arg("write")) { writeFileSync(ship, JSON.stringify({ name, version: "0.6.3", best: track.best[0], legs, others })); console.log(`written: ${ship.pathname}`); }
process.exit(0);
