#!/usr/bin/env node
// A first short training in the free practice game, on the processor, at low priority: tries small changes of the policy in pairs, on the same matches,
// and goes in the direction that does better (evolution strategy). Free, no Python needed. Numbers: docs/fortnite-practice.md.
//   train.mjs speed <folder>                      steps a second, in one page and in several
//   train.mjs train <folder> --minutes 15 --out w.json
//   train.mjs test <folder> --weights w.json --matches 50     against still, random and the hand-set beginning, on matches it has not seen
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, setPriority } from "node:os";
import { join } from "node:path";
import { dice } from "../../src/games/racing/schedule.js";
import { IN_PAGE, SIZE, handSet } from "./env.js";
import { openGame } from "./page.mjs";

const LOAD = join(homedir(), ".claude/chat-priority/LOAD"), PAIRS = 12, REACH = 0.25, PACE = 0.25, PLAYERS = 30;
const free = () => !existsSync(LOAD) || readFileSync(LOAD, "utf8").startsWith("OK");
/** What a match is worth: a good place, a long life, opponents out, damage, things to fight with. */
export const score = (r) => (PLAYERS - r.place) / PLAYERS + Math.min(1, r.time / 300) + 0.4 * r.kills + r.damage / 400 + 0.05 * Math.min(4, r.things);

const args = process.argv.slice(2), [what, folder] = args, opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const pages = async (n) => { const all = []; for (let i = 0; i < n; i++) { const g = await openGame(folder); await g.run(IN_PAGE); all.push(g); } return all; };
const play = (g, w, seed) => g.run(`window.__play(${JSON.stringify(w)}, ${seed})`);
/** Every job [weights, seed] on whichever page is free. */
async function share(all, jobs) {
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(all.map(async (g) => { while (next < jobs.length) { const i = next++; out[i] = await play(g, ...jobs[i]); } }));
  return out;
}
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const tell = (name, rs) => console.log(`${name.padEnd(10)} place ${mean(rs.map((r) => r.place)).toFixed(1)}, alive ${mean(rs.map((r) => r.time)).toFixed(0)} s, out ${mean(rs.map((r) => r.kills)).toFixed(2)}, damage ${mean(rs.map((r) => r.damage)).toFixed(0)}, won ${rs.filter((r) => r.won).length} of ${rs.length}, score ${mean(rs.map(score)).toFixed(2)}`);

async function speed() {
  for (const n of [1, 3]) {
    const all = await pages(n), t = performance.now(), jobs = Array.from({ length: n * 5 }, (_, i) => [handSet(), 9000 + i]), rs = await share(all, jobs), s = (performance.now() - t) / 1000, steps = rs.reduce((a, r) => a + r.steps, 0);
    console.log(`${n} page${n > 1 ? "s" : ""}: ${Math.round(steps / s)} steps a second = ${(steps / 30 / s).toFixed(0)} s of game in one second; a match ${(steps / 30 / rs.length).toFixed(0)} s of game, ${(s * n / rs.length).toFixed(2)} s on this Mac`);
    for (const g of all) await g.close();
  }
}

async function train() {
  const minutes = Math.min(20, Number(opt("minutes", 15))), end = Date.now() + minutes * 60_000, out = opt("out", "weights.json"), all = await pages(Number(opt("pages", 3))), random = dice(11);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  let w = opt("from") ? JSON.parse(readFileSync(opt("from"), "utf8")).weights : handSet(), round = 0, matches = 0;
  try {
    while (Date.now() < end) {
      if (!free()) { console.log("the Mac is busy; the training ends here"); break; }
      const noise = Array.from({ length: PAIRS }, () => Array.from({ length: SIZE }, normal)), jobs = [];
      for (const [i, e] of noise.entries()) for (const sign of [1, -1]) jobs.push([w.map((v, k) => v + sign * REACH * e[k]), 100_000 + round * 1000 + i]);
      const got = (await share(all, jobs)).map(score), gain = noise.map((_, i) => got[2 * i] - got[2 * i + 1]), scale = Math.sqrt(mean(gain.map((g) => g * g))) || 1;
      w = w.map((v, k) => v + PACE * REACH * mean(noise.map((e, i) => (gain[i] / scale) * e[k])) * Math.sqrt(PAIRS));
      matches += jobs.length; round++;
      writeFileSync(out, JSON.stringify({ weights: w, round, matches }));
      if (round % 5 === 0) console.log(`round ${round}, ${matches} matches, score ${mean(got).toFixed(2)}`);
    }
  } finally { for (const g of all) await g.close(); }
}

async function test() {
  const n = Number(opt("matches", 50)), all = await pages(Number(opt("pages", 3))), seeds = Array.from({ length: n }, (_, i) => 5_000_000 + i);
  try {
    for (const [name, w] of [["still", "still"], ["random", "random"], ["hand-set", handSet()], ...(opt("weights") ? [["trained", JSON.parse(readFileSync(opt("weights"), "utf8")).weights]] : [])]) tell(name, await share(all, seeds.map((s) => [w, s])));
  } finally { for (const g of all) await g.close(); }
}

if (!folder || !{ speed, train, test }[what]) { console.error("train.mjs speed|train|test <folder of the game>"); process.exit(2); }
setPriority(10);
await { speed, train, test }[what]();
process.exit(0);
