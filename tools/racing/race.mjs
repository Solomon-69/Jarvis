#!/usr/bin/env node
// Racing without the AI between two keys (docs/racing.md). PolyTrack first.
//   race.mjs learn "Summer 1"                       reads the track once, looks for a plan (minutes, low priority)
//   race.mjs rehearse "Summer 1" --tries 5          the plan on the real page in a browser without a window
//   race.mjs play "Summer 1" --app Safari --tries 5 the plan in the real window, which has to be in front with the track open
//     --legs yes: leg by leg, a failed leg again from its checkpoint; the surest way
//     --finish yes: play only; without it the drive stops at the last checkpoint, because the game puts every finished run on its public list
//   --late 12 (learn, play, rehearse): a plan of its own whose keys may come up to 12 ms late and whose taps are longer. Safari hands keys on up to
//     one picture (17 ms) late; the plan searched with 3 to 4 ms needed one to seven drives for a leg there (30 December 2026)
//   --pictures 1 (learn, play, rehearse): a plan whose keys all lie on the beat of the pictures, for Safari; 2, 3, … are other plans for the same track
//   race.mjs read --app Safari                      what the reader sees in the window now
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { drive } from "../../src/games/racing/drive.js";
import { expected } from "../../src/games/racing/expect.js";
import { playLegs, playUntil } from "../../src/games/racing/player.js";
import { openTrack } from "../../src/games/racing/polytrack/physics.js";
import { readRecording } from "../../src/games/racing/polytrack/recording.js";
import { openRehearsal } from "../../src/games/racing/polytrack/rehearse.js";
import { load, slug, study, version } from "../../src/games/racing/polytrack/study.js";
import { look, readHud } from "../../src/games/racing/reader.js";
import { dice, shaken } from "../../src/games/racing/schedule.js";
import { lineOf, searchLegs } from "../../src/games/racing/search.js";
import { openTeam } from "../../src/games/racing/team.js";

const KEYS = { up: "Up", left: "Left", down: "Down", right: "Right", reset: "r", restart: "t" }; // arrows: w and a lie elsewhere on a French keyboard
const [what, ...rest] = process.argv.slice(2), opts = {}, words = [];
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith("--")) opts[rest[i].slice(2)] = rest[++i]; else words.push(rest[i]);
const name = words.join(" "), tries = Number(opts.tries ?? 5), app = opts.app ?? "Safari", s = (ms) => `${(ms / 1000).toFixed(3)} s`;
const planFile = (dir) => join(dir, "plans", `${slug(name)}${opts.late ? `-late${Number(opts.late)}` : ""}${opts.pictures ? `-pictures${Number(opts.pictures)}` : ""}.json`);

/** How often the plan arrives when its keys come late, each time differently. */
function proof(car, plan, from, limit, { late, times = 15, seed = 77 }) {
  const random = dice(seed), all = [];
  for (let i = 0; i < times; i++) all.push(drive(car, shaken(plan, late, random, { clock: 17 }), { from, limit }));
  const there = all.filter((e) => e.finish !== null);
  return { late, arrived: there.length, of: times, mean: there.length ? Math.round(there.reduce((n, e) => n + e.finish, 0) / there.length) : null };
}

// Safari hands keys on once per picture (16.7 ms), whenever they were pressed (30 December 2026). When every key lies on the same beat, it moves all of
// them by the same time, and after a standing start that is no error: only 0 to 2 ms are left.
const beat = (seed) => [14, 20, 28, 40].map((beam, i) => ({ late: 2, piece: 100, half: 50, tap: 33, crew: 4, seed: seed * 10 + i, beam, lose: Math.min(i, 2) }));
const wide = (late) => [{ late, tap: 50, half: 80, crew: 8, beam: 18, lose: 1 }, { late, tap: 50, half: 80, crew: 8, seed: 2, beam: 26, lose: 2 }, { late: Math.round(late * 0.7), tap: 45, half: 75, crew: 8, seed: 3, beam: 30, lose: 2 }];
async function learn() {
  const dir = await study([name], { say: (n) => console.log(`reads ${n} from the page`) }), track = load(dir, name), car = await openTrack(dir, track), start = car.save();
  const best = readRecording(track.recordings[0]), line = lineOf(car, best, { from: start, limit: 600_000 }), begun = Date.now();
  console.log(`fastest run on the list: ${s(track.best[0])}, driven again here: ${s(drive(car, best, { from: start, limit: 600_000 }).finish)}`);
  car.grown();
  const part = `${planFile(dir)}.part`, have = existsSync(part) ? JSON.parse(readFileSync(part, "utf8")) : [];
  mkdirSync(join(dir, "plans"), { recursive: true });
  if (have.length) console.log(`goes on after ${have.length} legs that are known`);
  const team = await openTeam({ dir, track: name, line, members: opts.threads && Number(opts.threads) });
  let r;
  try { r = await searchLegs(car, line, { start, team, more: 0, have, ...(opts.late && { tries: wide(Number(opts.late)) }), ...(opts.pictures && { tries: beat(Number(opts.pictures)) }), done: (legs) => writeFileSync(part, JSON.stringify(legs)), say: (leg, ms, b) => { if (ms % 1800 < 120) console.log(`leg ${leg + 1}, ${s(ms)}, cost ${Math.round(b.cost)}, ${Math.round((Date.now() - begun) / 1000)} s of search`); } }); } finally { await team.close(); }
  for (const [i, l] of r.legs.entries()) console.log(`leg ${i + 1}: ${l.plan ? `arrives after ${s(Math.max(...l.ends))}` : "no plan that brings every drive there"}`);
  if (!r.arrived) { process.exitCode = 1; return; }
  const limit = r.legs.at(-1).from + Math.max(...r.legs.at(-1).ends) + 5000, e = expected(car, r.plan, { from: start, limit }), proofs = [3, 6, 10].map((late) => proof(car, r.plan, start, limit, { late }));
  writeFileSync(planFile(dir), JSON.stringify({ name, keys: KEYS, best: track.best[0], plan: r.plan, legs: r.legs.map(({ from, ends, lost, plan, end, checkpoint }) => ({ from, ends, lost, plan, end, checkpoint })), expect: e.expect, end: e.end, proofs }));
  console.log(`plan: ${s(e.end)} (best on the list ${s(track.best[0])}); ${proofs.map((p) => `keys up to ${p.late} ms late: ${p.arrived} of ${p.of}`).join("; ")}`);
}

const made = async () => { const f = planFile(await study([name])); if (!existsSync(f)) throw new Error(`no plan for ${name} yet: race.mjs learn "${name}"`); return { ...JSON.parse(readFileSync(f, "utf8")), keys: KEYS }; };

const told = (r) => `${r.finished ? `${r.checkpoint !== null && opts.finish === undefined && what === "play" ? "last checkpoint" : "arrived"}, ${s(r.ms)}` : `not arrived, checkpoint ${r.checkpoint}`}; drives for each leg: ${r.legs.join(", ")}; latest key ${r.late_us / 1000} ms late`;
async function rehearse() {
  const m = await made(), stage = await openRehearsal(await version(), name);
  try {
    for (let n = 1; n <= tries && opts.legs; n++) console.log(`${n}: ${told(await playLegs(stage.x, "", m, { say: (leg, k, there, hud) => console.log(`  leg ${leg}, drive ${k}: ${there ? "reached" : "again"}, ${JSON.stringify(hud)}`) }))}`);
    for (let n = 1; n <= tries && !opts.legs; n++) {
      const r = await stage.play(m.plan, { limit: m.end + 5000 });
      const off = Object.entries(r.arrived).flatMap(([k, l]) => l.map((t, i) => t - (m.plan[k]?.[i] ?? t))).sort((a, b) => a - b);
      console.log(`${n}: ${r.end.finish !== null ? `arrived, ${s(r.end.finish)}` : `not arrived, checkpoint ${r.end.checkpoint}, clock ${s(r.end.ms)}`}; keys ${off[0]} to ${off.at(-1)} ms beside the plan`);
    }
    console.log(`kept from the lists of best times: ${stage.page.refused.length}`);
  } finally { if (opts.picture) writeFileSync(opts.picture, await stage.page.picture().catch(() => "")); await stage.close(); }
}

async function screen() { const { NativeExecutor } = await import("../../src/executor/native.js"); return new NativeExecutor(); }
async function play() {
  const m = await made(), x = await screen();
  if (!opts.finish) {
    // The game sends every finished run to its public list by itself, under the name in its profile. Solomon, 29 Dec 2026: only under a name that says it is a bot.
    if (!opts.legs) throw new Error("a drive in one go ends at the finish, and the game then puts the run on its public list. Name the player as a bot in the game first, then add --finish yes; or use --legs yes, which stops at the last checkpoint");
    m.legs = m.legs.filter((l) => l.checkpoint !== null);
    console.log("stops at the last checkpoint (--finish yes drives on to the finish, and the game then puts the run on its public list)");
  }
  if (opts.legs) return console.log(told(await playLegs(x, app, m, { tries: 12, say: (leg, n, there) => console.log(`leg ${leg}, drive ${n}: ${there ? "reached" : "again"}`) })));
  const all = await playUntil(x, app, m, { tries, say: (n, r) => console.log(`${n}: ${r.finished ? `arrived, ${s(r.ms)}` : `not arrived, checkpoint ${r.checkpoint}, clock ${s(r.ms)}${r.lostAt === null ? "" : `, off the plan from ${s(r.lostAt)}`}`}; ${r.seen.length} readings; latest key ${r.late_us === null ? "?" : r.late_us / 1000} ms late`) });
  if (opts.log) writeFileSync(opts.log, JSON.stringify(all));
}
const read = async () => { const r = await look(await screen(), app); console.log(readHud(r.text), r.text.map((l) => l.text).join(" | ").slice(0, 400)); };

const run = { learn, rehearse, play, read }[what];
if (!run || (what !== "read" && !name)) { console.error("race.mjs learn|rehearse|play \"<track>\" [--tries 5] [--app Safari], or race.mjs read"); process.exit(2); }
await run();
process.exit(process.exitCode ?? 0);
