#!/usr/bin/env node
// surer.mjs "Summer 1" <leg 1..> --minutes 8 --seed 1: makes the plans of one leg arrive more often, played the way Safari hands keys on: every key with the next
// picture (60 a second, anywhere against the clock), 0 to 4 ms more, now and then a whole picture late. Small changes picture by picture; what counts is only how many of the drives arrive, then the time.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setPriority } from "node:os";
import { openTrack } from "../../src/games/racing/polytrack/physics.js";
import { load, slug, study } from "../../src/games/racing/polytrack/study.js";
import { dice } from "../../src/games/racing/schedule.js";
const PICTURE = 1000 / 60, NOISE_MS = 4, SLIP = 0.015, RESET_MS = 60, DRIVES = 24, NAMES = ["up", "right", "down", "left"], STILL_KMH = 8;
const [name, legText] = process.argv.slice(2), arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, leg = Number(legText) - 1, seed = Number(arg("seed", 1)), random = dice(seed * 101 + leg); setPriority(5);
const dir = await study([name]), track = load(dir, name), car = await openTrack(dir, track), ship = new URL(`../../src/games/racing/plans/polytrack-${slug(name)}.json`, import.meta.url);
const all = [JSON.parse(readFileSync(ship, "utf8")), ...readdirSync(join(dir, "plans")).filter((f) => f.startsWith(slug(name)) && !f.includes("late")).map((f) => JSON.parse(readFileSync(join(dir, "plans", f), "utf8")))];
const plansOf = (i) => all.flatMap((d) => (Array.isArray(d) ? [d[i]] : [d.legs?.[i], ...[d.others?.[i] ?? []].flat()])).filter((l) => l?.plan), last = all[0].legs.length - 1;
/** A plan as one set of keys for each picture. */
const toRow = (l) => { const n = Math.ceil((l.end ?? Math.max(...l.ends) + 240) / PICTURE) + 6, row = new Uint8Array(n); NAMES.forEach((k, b) => { const t = l.plan[k] ?? []; for (let i = 0; i < t.length; i += 2) for (let f = Math.round(t[i] / PICTURE); f < Math.min(n, Math.round((t[i + 1] ?? 1e9) / PICTURE)); f++) row[f] |= 1 << b; }); return row; };
const toPlan = (row) => { const plan = {}; NAMES.forEach((k, b) => { const l = []; let on = false; row.forEach((m, f) => { const now = !!(m & (1 << b)); if (now !== on) { l.push(Math.round(f * PICTURE)); on = now; } }); if (l.length) plan[k] = l; }); return plan; };
const onOf = Array.from({ length: 16 }, (_, m) => ({ up: !!(m & 1), right: !!(m & 2), down: !!(m & 4), left: !!(m & 8) }));
/** One drive from `memory`: when it was there, or null. Ends early when the car stands. */
function go(memory, row, goal, d) {
  car.load(memory); const at = d() * PICTURE; let ms = 0, still = 0, hold = 0, before = 0;
  for (let f = 0; f < row.length + (goal === null ? 90 : 6); f++) {
    const want = row[Math.min(f - 1, row.length - 1)] ?? 0; if (want === hold || d() > SLIP) hold = want; // now and then a change comes one picture late
    const until = Math.round(at + f * PICTURE + d() * NOISE_MS), keys = onOf[before]; before = hold; // the keys of this picture begin at `until`
    for (; ms < until; ms++) { car.step(keys); if (goal === null && car.finished()) return ms; }
    if (f % 6 === 0) { const s = car.state(); if (goal !== null && s.checkpoint >= goal) return ms; still = f > 60 && Math.abs(s.kmh) < STILL_KMH ? still + 1 : 0; if (still > 2) return null; }
  }
  return null;
}
const rate = (memory, row, goal, { drives = DRIVES, from = 5, least = 0 } = {}) => { let there = 0, sum = 0; for (let n = 0; n < drives; n++) { const ms = go(memory, row, goal, dice(from * 1000 + n)); if (ms !== null) { there++; sum += ms; } if (there + drives - n - 1 < least) break; } return { there, mean: there ? sum / there : Infinity }; };
const better = (a, b) => a.there > b.there || (a.there === b.there && a.mean < b.mean - 5);
let memory = car.save();
for (let i = 0; i < leg; i++) { const l = plansOf(i).map(toRow); for (let n = 0; ; n++) { if (n > 400) throw new Error(`leg ${i + 1} never arrives`); if (go(memory, l[n % l.length], i + 1, dice(n)) === null) continue; for (let k = 0; k < RESET_MS; k++) car.step({ reset: true }); break; } memory = car.save(); }
const goal = leg < last ? leg + 1 : null, end = Date.now() + Number(arg("minutes", 8)) * 60_000, out = join(dir, "plans", `${slug(name)}-surer-${leg + 1}-${seed}.json`);
let pool = plansOf(leg).map(toRow).map((row) => ({ row, ...rate(memory, row, goal) })).sort((a, b) => (better(a, b) ? -1 : 1)).slice(0, 4), tried = 0, said = 0; console.log(`leg ${leg + 1}: begins with ${pool.map((p) => `${p.there}/${DRIVES}`).join(", ")}`);
const change = (row) => { const r = row.slice(), n = random() < 0.6 ? 1 : 2 + Math.floor(random() * 2); for (let c = 0; c < n; c++) { const f = 12 + Math.floor(random() * (r.length - 14)), bit = [1, 2, 8, 2, 8, 2, 8, 4][Math.floor(random() * 8)], what = random();
  if (what < 0.55) { const edges = []; for (let k = 13; k < r.length; k++) if ((r[k] ^ r[k - 1]) & bit) edges.push(k); if (!edges.length) continue; const e = edges[Math.floor(random() * edges.length)], by = 1 + Math.floor(random() ** 2 * 4), on = r[e] & bit; if (random() < 0.5) for (let k = e; k < Math.min(r.length, e + by); k++) r[k] = on ? r[k] & ~bit : r[k] | bit; else for (let k = Math.max(12, e - by); k < e; k++) r[k] = on ? r[k] | bit : r[k] & ~bit; }
  else { const long = 1 + Math.floor(random() ** 2 * 14), on = random() < 0.5; for (let k = f; k < Math.min(r.length, f + long); k++) { r[k] = on ? r[k] | bit : r[k] & ~bit; if (on && bit === 2) r[k] &= ~8; if (on && bit === 8) r[k] &= ~2; } } } return r; };
while (Date.now() < end) {
  const from = pool[Math.floor(random() ** 1.5 * pool.length)], row = change(from.row), got = rate(memory, row, goal, { least: pool.at(-1).there }); tried++;
  if (got.there < pool.at(-1).there || !better(got, pool.at(-1)) || pool.some((p) => p.there === got.there && Math.abs(p.mean - got.mean) < 0.5)) continue;
  pool = [...pool, { row, ...got }].sort((a, b) => (better(a, b) ? -1 : 1)).slice(0, 6);
  if (pool[0].there > said) { said = pool[0].there; console.log(`${Math.round((Date.now() - end) / 1000 + Number(arg("minutes", 8)) * 60)} s, ${tried} tried: ${pool.map((p) => `${p.there}/${DRIVES}`).join(", ")}, ${(pool[0].mean / 1000).toFixed(2)} s`); }
}
const fresh = pool.map((p) => ({ ...p, ...rate(memory, p.row, goal, { drives: 60, from: 77 }) })).sort((a, b) => (better(a, b) ? -1 : 1)); // on drives they were not chosen by
console.log(`leg ${leg + 1}, seed ${seed}: ${tried} tried; on 60 new drives: ${fresh.map((p) => `${Math.round(p.there / 0.6)} % ${(p.mean / 1000).toFixed(2)} s`).join(", ")}`);
const legs = Array(last + 1).fill(null); legs[leg] = { plan: toPlan(fresh[0].row), end: Math.round(fresh[0].row.length * PICTURE), checkpoint: goal }; const others = Array(last + 1).fill([]); others[leg] = fresh.slice(1, 4).map((p) => ({ plan: toPlan(p.row), end: Math.round(p.row.length * PICTURE), checkpoint: goal }));
writeFileSync(out, JSON.stringify({ name, legs, others })); process.exit(0);
