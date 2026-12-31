#!/usr/bin/env node
// why.mjs <folder> [--matches 40] [--set '{}']: how the skilled player dies. One line for all matches, for finding the biggest cause first.
import { IN_PAGE } from "./env.js"; import { openGame } from "./page.mjs"; import { SKILL_IN_PAGE, START } from "./skill.js";
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, n = Number(opt("matches", 40)), set = { ...START, ...JSON.parse(opt("set", "{}")) };
const g = await openGame(args[0]), all = []; await g.run(IN_PAGE); await g.run(SKILL_IN_PAGE); const begun = Date.now();
for (let i = 0; i < n; i++) all.push(await g.run(`window.__skilled(${JSON.stringify(set)}, ${3_000_000 + i})`));
await g.close(); const lost = all.filter((r) => !r.won && r.hits.length), share = (f) => `${lost.filter(f).length}/${lost.length}`, mean = (l) => (l.reduce((a, b) => a + b, 0) / (l.length || 1)).toFixed(1), last = (r) => r.hits.at(-1), fight = (r) => r.hits.filter((h) => last(r).t - h.t < 8);
const tally = (f) => Object.entries(lost.reduce((o, r) => ({ ...o, [f(r)]: (o[f(r)] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ");
console.log(`${n} matches in ${((Date.now() - begun) / 1000).toFixed(0)} s; place ${mean(all.map((r) => r.place))}, alive ${mean(all.map((r) => r.time))} s, eliminations ${mean(all.map((r) => r.kills))}, won ${all.filter((r) => r.won).length}`);
console.log(`killed by the storm ${share((r) => last(r).by === "storm")}; killer not seen ${share((r) => !last(r).saw)}; two or more shooters in the last 8 s ${share((r) => new Set(fight(r).map((h) => h.by)).size > 1)}; began the last fight below 60 ${share((r) => fight(r)[0].was < 60)}; within 30 s ${share((r) => r.time < 30)}`);
console.log(`range of the killer ${mean(lost.map((r) => last(r).d))} m; last 8 s: from ${mean(lost.map((r) => fight(r)[0].was))}, for ${mean(lost.map((r) => last(r).t - fight(r)[0].t))} s; own gun: ${tally((r) => last(r).gun)}; the killer's: ${tally((r) => last(r).with)}`);
console.log("places", all.map((r) => r.place).join(" ")); process.exit(0);
