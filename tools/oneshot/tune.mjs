#!/usr/bin/env node
// tune.mjs <folder> <file of settings, one JSON a line> [--matches 100] [--from 3000000] [--pages 2]: each line of settings on the same training matches, best first. Never the test matches (5,000,000 on).
import { readFileSync } from "node:fs"; import { setPriority } from "node:os"; import { IN_PAGE } from "./env.js"; import { openGame } from "./page.mjs"; import { SKILL_IN_PAGE, START } from "./skill.js";
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : Number(args[i + 1]); }, n = opt("matches", 100), from = opt("from", 3_000_000), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length; setPriority(10);
const end = Date.now() + opt("seconds", 100) * 1000, lines = readFileSync(args[1], "utf8").split("\n").filter(Boolean), out = lines.map(() => []), jobs = Array.from({ length: n / 10 }, (_, b) => lines.map((_, k) => [k, b])).flat();
await Promise.all(Array.from({ length: opt("pages", 2) }, async () => { const g = await openGame(args[0]); await g.run(IN_PAGE); await g.run(SKILL_IN_PAGE);
  for (let j; Date.now() < end && (j = jobs.shift());) out[j[0]].push(...await g.run(`Promise.all(Array.from({ length: 10 }, (_, i) => window.__skilled(${JSON.stringify({ ...START, ...JSON.parse(lines[j[0]]) })}, ${from + j[1] * 10} + i))).then((l) => l.map(({ hits, ...r }) => r))`)); await g.close(); }));
const least = Math.min(...out.map((r) => r.length)); console.log(`${least} matches each`);
const rows = out.map((r) => r.slice(0, least)).map((r, k) => ({ set: lines[k], won: r.filter((x) => x.won).length / r.length, place: mean(r.map((x) => x.place)), kills: mean(r.map((x) => x.kills)), time: mean(r.map((x) => x.time)) }));
for (const r of rows.sort((a, b) => b.won * 30 - b.place - a.won * 30 + a.place)) console.log(`won ${(r.won * 100).toFixed(1).padStart(4)} %  place ${r.place.toFixed(1)}  elim ${r.kills.toFixed(1)}  alive ${r.time.toFixed(0)} s  ${r.set}`); process.exit(0);
