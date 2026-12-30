// "Play PolyTrack": opens the game, waits for the start line and drives the plan of its first track, without the AI between two keys (docs/racing.md).
// Stops at the last checkpoint until the person of this Mac has asked for the finish (race-name.js): the game puts every finished run on its public list by itself.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { platform } from "../../platform/index.js";
import { frontApp } from "../../executor/pen.js";
import { playLegs } from "../../games/racing/player.js";
import { openWays } from "../../games/racing/ways.js";
import { look, readHud } from "../../games/racing/reader.js";
import { runWebGo } from "../live/web-tools.js";
import { showOpenTab } from "./open-tab.js";
import { pressed } from "./menu-button.js";
import { ask, drove, inPlace, placed, remember, remembered, session, setName } from "./race-name.js";

const GAME = "https://www.kodub.com/apps/polytrack", KEYS = { up: "Up", left: "Left", down: "Down", right: "Right", reset: "r", restart: "t" };
const LINE_MS = 25_000, POLL_MS = 400, TRIES = 10, BACK_MS = 900, NAME_TRIES = 8;
const NAME = [[0, 0.16, 0.11, 0.26], [0, 0.1, 0.11, 0.2]]; // where the track's name stands: in the whole picture its slanted letters read "SUnmEP 1", in this cut "Summer 1"; the second cut: a window with one tab has no row of tabs, so the page stands higher (30 Dec 2026)
const OURS = /\bsummer\s*[1lI|]/i; // the 1 is read as a small L now and then
const plan = () => JSON.parse(readFileSync(new URL("../../games/racing/plans/polytrack-summer-1.json", import.meta.url), "utf8"));
const waysOf = (m) => openWays(join(platform.stateDir(), "polytrack-ways.json"), m); // which plan arrives how often on this Mac
const toFront = (app) => platform.openApp(app, { front: true }).catch(() => {});
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), secs = (ms) => (ms / 1000).toFixed(1);

/** Words that want the game driven now: "play PolyTrack", "open poly track and drive". */
const TRACK = String.raw`\bpol(?:y|ly|lie) ?tracks?\b`, BEFORE = String.raw`^\W*(?:(?:hey )?jarvis\W+)?(?:(?:please|can you|could you|now|go and) )*`;
const WANTS = new RegExp(`${BEFORE}(?:play|drive|race|start|open|launch|do)\\b[^?]*${TRACK}(?![^?]*\\b(?:finish|record|leaderboard|build|editor|edit)\\b)[^?]*$`, "i"), BARE = new RegExp(`${BEFORE}${TRACK}\\W*$`, "i");
/** The name alone counts too: spoken fast, "play" is swallowed by the name before it ("Jarvis, play PolyTrack" was heard as "Poly track.", 30 Dec 2026). */
export const wantsRace = (words) => { const w = String(words ?? "").trim(); return WANTS.test(w) || (!w.includes("?") && BARE.test(w)); };

/** `finish`: the words asked for it; `name`: the answer to whose name stands on the list ("game": the one set there); `only`: the new name, no race. */
export async function runRace({ finish = false, name: as = null, only = false } = {}, { rt, signal, go = runWebGo, back = showOpenTab, front = frontApp, wait = sleep, made = plan, known = remembered, keep = remember, rename = setName, where = session, bring = toFront, ways = waysOf } = {}) {
  const before = known();
  if (finish && !before && !as) return { text: `ok: ${ask()}` };
  const x = rt?.engine?.x ?? rt?.executor;
  if (typeof x?.op !== "function") return { text: "error: no keys can be pressed here" };
  const stopped = () => signal?.aborted === true, m = made();
  const url = async (app) => String((await x.page?.(app).catch(() => null))?.url ?? "");
  let app = (await front().catch(() => null))?.name ?? "Safari";
  if (!/polytrack/i.test(await url(app)) && await back("kodub.com/apps/polytrack")) app = "Safari";
  else if (!/polytrack/i.test(await url(app))) { const r = await go({ url: GAME }, { rt }); if (/^error/.test(r?.text ?? "")) return { text: r.text }; app = r?.app ?? "Safari"; }
  await bring(app); // a browser just started stands behind the others, and the game takes no click there (30 Dec 2026)
  const called = as ?? before?.name ?? null, here = called && called !== "game" ? await where(app) : null;
  if (called && called !== "game" && !(inPlace(called, here) && !as)) {
    await wait(BACK_MS);
    if (!await rename(x, app, called, { stopped, log: (s) => rt?.log?.(s) })) return stopped() ? { text: "stopped by the user" } : { app, text: `error: the name ${called} could not be set in PolyTrack in this window${only ? "" : ", so no race was finished. Do not drive or finish one by hand: it would stand on the public list under another name. Say this to the user"}` };
  }
  if (called) placed(called, here);
  if (only) { if (before) keep(as); return { app, text: `ok: Your name in PolyTrack is ${as} now.` }; }
  if (as) keep(as);
  let hud = null, bad = "";
  for (const end = Date.now() + LINE_MS; Date.now() < end && !stopped(); await wait(POLL_MS)) {
    hud = await look(x, app).then((r) => readHud(r.text), (e) => { bad = e.message; return null; });
    if (hud?.of) break;
    if (await pressed(x, app, `${m.name} .*`).catch(() => false) || await pressed(x, app, "Play").catch(() => false)) await wait(BACK_MS); // who has played before gets the menu first
  }
  if (stopped()) return { text: "stopped by the user" };
  if (!hud?.of) rt?.log?.(`race: no numbers read in ${app}: ${bad || JSON.stringify(hud)}`);
  if (!hud?.of) return { app, text: "error: PolyTrack is open, but no start line is to be seen: a menu is open, or the page still loads" };
  if (hud.ms > 0) { await x.op("hold", { app, presses: [{ key: KEYS.restart, at: 0, ms: 60 }] }, 5000); await wait(BACK_MS); } // the name only stands at the start line
  let name = ""; // a page just loaded draws its numbers before the name
  for (let i = 0; i < NAME_TRIES && !stopped() && !OURS.test(name); i++) { if (i) await wait(POLL_MS); name = (await x.figures(app, NAME).catch(() => null))?.text?.map((l) => l.text).join(" ") ?? ""; }
  if (hud.of !== m.legs.length - 1 || !OURS.test(name)) rt?.log?.(`race: ${hud.of} checkpoints, the name reads "${name}"`);
  if (hud.of !== m.legs.length - 1 || !OURS.test(name)) return { app, text: `error: another track than ${m.name} is open, and I only know the way for ${m.name} so far` };
  const through = !!before || !!as, all = m.legs.filter((l) => l.checkpoint !== null), legs = through ? m.legs : all, r = await playLegs(x, app, { legs, others: m.others, keys: KEYS }, { tries: TRIES, stop: stopped, memo: ways(m), onCrash: (c) => rt?.log?.(`race: off the plan in leg ${c.leg} after ${Math.round(c.at)} ms: ${c.hud?.kmh} km/h where the plan has ${Math.min(...c.expect)} to ${Math.max(...c.expect)}, clock ${c.hud?.ms}`), say: (leg, n, there, hud, way) => rt?.log?.(`race: leg ${leg}, drive ${n}, plan ${way + 1}: ${there ? "arrived" : "again"}, clock ${hud?.ms}`) });
  drove();
  if (stopped()) return { text: "stopped by the user" };
  const best = m.best ? ` The best player needs ${secs(m.best)} seconds to the finish.` : "";
  if (!r.finished) return { app, text: `error: only ${r.checkpoint ?? 0} of ${all.length} checkpoints on ${m.name}, after ${r.legs.reduce((a, b) => a + b, 0)} drives` };
  if (through) return { app, text: `ok: I finished ${m.name} in ${secs(r.ms)} seconds.${best} The game's public list keeps the best finished run, under the name set in the game.` };
  return { app, text: `ok: I drove ${m.name} through all ${all.length} checkpoints in ${secs(r.ms)} seconds.${best} I stopped before the finish line, because PolyTrack puts every finished run on its public list. Say “finish the race” if you want it there.` };
}
