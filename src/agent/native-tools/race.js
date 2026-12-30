// "Play PolyTrack": opens the game, waits for the start line and drives the plan of its first track, without the AI between two keys (docs/racing.md).
// Stops at the last checkpoint: the game puts every finished run on its public list by itself, and only the user may decide that.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { platform } from "../../platform/index.js";
import { frontApp } from "../../executor/pen.js";
import { playLegs } from "../../games/racing/player.js";
import { look, readHud } from "../../games/racing/reader.js";
import { runWebGo } from "../live/web-tools.js";
import { showOpenTab } from "./open-tab.js";
import { pressed } from "./menu-button.js";

const GAME = "https://www.kodub.com/apps/polytrack", KEYS = { up: "Up", left: "Left", down: "Down", right: "Right", reset: "r", restart: "t" };
const LINE_MS = 25_000, POLL_MS = 400, TRIES = 10, BACK_MS = 900, NAME_TRIES = 8;
const NAME = [0, 0.16, 0.11, 0.26]; // where the track's name stands: in the whole picture its slanted letters read "SUnmEP 1", in this cut "Summer 1" (30 Dec 2026)
const plan = () => JSON.parse(readFileSync(new URL("../../games/racing/plans/polytrack-summer-1.json", import.meta.url), "utf8"));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), secs = (ms) => (ms / 1000).toFixed(1);

/** Words that want the game driven now: "play PolyTrack", "open poly track and drive". */
const TRACK = String.raw`\bpol(?:y|ly|lie) ?tracks?\b`, BEFORE = String.raw`^\W*(?:(?:hey )?jarvis\W+)?(?:(?:please|can you|could you|now|go and) )*`;
const WANTS = new RegExp(`${BEFORE}(?:play|drive|race|start|open|launch|do)\\b[^?]*${TRACK}(?![^?]*\\b(?:finish|record|leaderboard|build|editor|edit)\\b)[^?]*$`, "i"), BARE = new RegExp(`${BEFORE}${TRACK}\\W*$`, "i");
/** The name alone counts too: spoken fast, "play" is swallowed by the name before it ("Jarvis, play PolyTrack" was heard as "Poly track.", 30 Dec 2026). */
export const wantsRace = (words) => { const w = String(words ?? "").trim(); return WANTS.test(w) || (!w.includes("?") && BARE.test(w)); };

/** The name under which races may be finished on this Mac, or null. PolyTrack puts every finished run on its public list and its terms forbid such help, so
 *  Jarvis stops before the line unless the user of this Mac has decided otherwise: polytrack-bot.json, {"finish": true, "name": "..."}, a name that says bot. */
export function botName(file = join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "polytrack-bot.json")) {
  try { const s = JSON.parse(readFileSync(file, "utf8")); return s.finish === true && /bot\b/i.test(s.name) ? String(s.name) : null; } catch { return null; }
}

export async function runRace(_, { rt, signal, go = runWebGo, back = showOpenTab, front = frontApp, wait = sleep, made = plan, bot = botName } = {}) {
  const x = rt?.engine?.x ?? rt?.executor;
  if (typeof x?.op !== "function") return { text: "error: no keys can be pressed here" };
  const stopped = () => signal?.aborted === true, m = made();
  const url = async (app) => String((await x.page?.(app).catch(() => null))?.url ?? "");
  let app = (await front().catch(() => null))?.name ?? "Safari";
  if (!/polytrack/i.test(await url(app)) && await back("kodub.com/apps/polytrack")) app = "Safari";
  else if (!/polytrack/i.test(await url(app))) { const r = await go({ url: GAME }, { rt }); if (/^error/.test(r?.text ?? "")) return { text: r.text }; app = r?.app ?? "Safari"; }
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
  for (let i = 0; i < NAME_TRIES && !stopped() && !/\w \d/.test(name); i++) { if (i) await wait(POLL_MS); name = (await x.figures(app, [NAME]).catch(() => null))?.text?.map((l) => l.text).join(" ") ?? ""; }
  if (hud.of !== m.legs.length - 1 || !/\bsummer\s*1\b/i.test(name)) rt?.log?.(`race: ${hud.of} checkpoints, the name reads "${name}"`);
  if (hud.of !== m.legs.length - 1 || !/\bsummer\s*1\b/i.test(name)) return { app, text: `error: another track than ${m.name} is open, and I only know the way for ${m.name} so far` };
  const as = bot(), all = m.legs.filter((l) => l.checkpoint !== null), legs = as ? m.legs : all, r = await playLegs(x, app, { legs, others: m.others, keys: KEYS }, { tries: TRIES, stop: stopped });
  if (stopped()) return { text: "stopped by the user" };
  const best = m.best ? ` The best player needs ${secs(m.best)} seconds to the finish.` : "";
  if (!r.finished) return { app, text: `error: only ${r.checkpoint ?? 0} of ${all.length} checkpoints on ${m.name}, after ${r.legs.reduce((a, b) => a + b, 0)} drives` };
  if (as) return { app, text: `ok: I finished ${m.name} in ${secs(r.ms)} seconds, under the name “${as}”.${best}` };
  return { app, text: `ok: I drove ${m.name} through all ${all.length} checkpoints in ${secs(r.ms)} seconds.${best} I stopped before the finish line, because PolyTrack puts every finished run on its public list.` };
}
