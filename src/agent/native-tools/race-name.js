// Who may drive over PolyTrack's finish line, and under which name. No setting: a person asks for it in their own words ("finish the race in PolyTrack").
// The first time Jarvis says what that means and asks for a name; the answer is kept on this Mac, and from then on every race is finished.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { platform } from "../../platform/index.js";
import { pressed } from "./menu-button.js";

const FILE = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "polytrack.json");
const ASKED_MS = 5 * 60_000, DRIVEN_MS = 15 * 60_000, LONGEST = 30, STEPS = 12, POLL_MS = 700, IN_GAME = "game";
export const ASK = "A finished run goes on PolyTrack's public list, and the game's rules forbid software players: runs can be removed and your internet address blocked. If you want that, what name should stand there? Say a name, or “the name in the game”. From then on I finish every race.";

/** {name} once the person of this Mac has asked for finished races, else null. */
export function remembered(file = FILE()) { try { const s = JSON.parse(readFileSync(file, "utf8")); return s.finish === true ? s : null; } catch { return null; } }
export function remember(name, file = FILE()) { writeFileSync(file, JSON.stringify({ finish: true, name, since: new Date().toISOString() })); }

let asked = -Infinity, driven = -Infinity;
export const ask = (now = Date.now()) => { asked = now; return ASK; };
export const drove = (now = Date.now()) => { driven = now; };
export const forget = () => { asked = driven = -Infinity; };

const START = String.raw`^\W*(?:(?:hey )?jarvis\W+)?(?:(?:please|can you|could you|now|ok|okay|yes) ?,? )*`;
const GOAL = String.raw`\b(?:finish|complete|(?:to|over|across|cross) the (?:end|line|finish)|(?:a|the|my|new|world) (?:new )?(?:world )?record)\b`;
const DO = new RegExp(`${START}(?:finish|complete|cross|play|drive|race|set|beat|get|break|make|do|go for|go)\\b`, "i"), TRACK = /\bpol(?:y|ly|lie) ?tracks?\b/i;
const EDITS = /\b(?:build|editor|edit)\b/i;
/** Words that ask for a race to the finish. Without the game's name only shortly after a race. */
export function wantsFinish(words, now = Date.now()) {
  const w = String(words ?? "").trim();
  if (w.includes("?") || EDITS.test(w) || !DO.test(w) || !new RegExp(GOAL, "i").test(w)) return false;
  return TRACK.test(w) || (now - driven < DRIVEN_MS && /\b(?:race|run|track|line|record)\b/i.test(w));
}

const LEAD = /^\W*(?:(?:hey )?jarvis\W+)?(?:(?:yes|ok|okay|please)\W+)?(?:(?:just )?(?:call me|my name is|the name is|the name should be|use the name|use|put|write|take|it's|it is|name me)\s+)?/i;
const SAME = /^(?:the (?:name|one) (?:that is |that's )?(?:already )?(?:set )?(?:in|from) (?:the game|polytrack)|(?:keep|leave) (?:it|the name)(?: as it is)?|the same(?: name)?)\W*$/i;
const NOT_A_NAME = /^(?:no|nope|never|don't|do not|stop|cancel|forget|what|who|why|how|when|where|is|are|can|open|close|play|show|search|find|turn|set|go|finish|send|start|make|tell|quit)\b/i;
/** The name in an answer to the question above: {name}, {name: "game"} for the one set in the game, or null. Words that are no name take the question back. */
export function nameAnswer(words, now = Date.now()) {
  if (now - asked > ASKED_MS) return null;
  const said = String(words ?? "").replace(LEAD, "").replace(/[\s.!]+$/, "").replace(/^["“'](.*)["”']$/, "$1").trim();
  if (SAME.test(said)) return { name: IN_GAME };
  if (!said || said.includes("?") || said.length > LONGEST || said.split(/\s+/).length > 4 || NOT_A_NAME.test(said)) { asked = -Infinity; return null; }
  return { name: said };
}

const RENAME = /\b(?:change|set) my (?:name in poly ?track|poly ?track (?:nick)?name) to\s+(.+)$/i;
/** The arguments of the race these words want, or null: an answer with a name, a request for the finish, or a new name without a race. */
export function finishCall(words, now = Date.now()) {
  const other = RENAME.exec(String(words ?? ""))?.[1].replace(/[\s.!]+$/, "");
  if (other && other.length <= LONGEST) return { name: other, only: true };
  const n = nameAnswer(words, now);
  if (n) { asked = -Infinity; return { finish: true, ...n }; }
  return wantsFinish(words, now) ? { finish: true } : null;
}

/** Safari keeps the game's profile only until it quits (the game is a page within a page), and then every run would stand there as "Anonymous": so the
 * name is looked at once for each start of the browser. */
let written = null;
export const session = (app) => new Promise((ok) => execFile("/usr/bin/pgrep", ["-x", app], (e, out) => ok(e ? null : `${app} ${String(out).trim().split("\n")[0]}`)));
export const inPlace = (name, where) => where !== null && written === `${where} ${name}`;
export const placed = (name, where) => { written = where === null ? null : `${where} ${name}`; };

const lines = async (x, app) => String(await x.ax(app).catch(() => "")).split("\n").map((l) => l.trim());
const numbered = (l) => Number(/^(\d+)/.exec(l ?? "")?.[1]);
async function click(x, app, index) { const e = await x.op("element", { app, index }, 3000); await x.clickPoint(app, [e.left + e.width / 2, e.top + e.height / 2]); }
/** The button with the player's name stands right after "Switch Profile" in the garage. */
const nameButton = (page) => { const at = page.findIndex((l) => /^\d+ button Switch Profile$/.test(l)); return at < 0 ? null : page.slice(at + 1).find((l) => /^\d+ button /.test(l)) ?? null; };

/** At the start line the page tells assistive apps about no button at all (first visit, 30 December 2026): "Exit" is read from the picture then. */
async function exitSeen(x, app) {
  const r = await x.figures?.(app, [[0, 0, 0.3, 0.3]]).catch(() => null), t = r?.text?.find((l) => /^exi[tl1i]$/i.test(l.text.trim()));
  if (!t) return `the picture reads "${r?.text?.map((l) => l.text).join(" / ").slice(0, 80) ?? "nothing"}"`;
  await x.clickPoint(app, [(t.x + t.width / 2) / (r.scale ?? 1), (t.y + t.height / 2) / (r.scale ?? 1)]);
}

/** Writes `name` into the game's own profile, as a player does it, and leaves the garage. True when the game shows it afterwards. */
export async function setName(x, app, name, { wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), stopped = () => false, log = () => {} } = {}) {
  const until = async (look) => { for (let i = 0; i < STEPS && !stopped(); i++) { const got = look(await lines(x, app)); if (got) return got; await wait(POLL_MS); } return null; };
  const shows = (b) => b?.replace(/^\d+ button /, "") === name;
  let button = null;
  for (let i = 0; i < STEPS && !stopped() && !(button = nameButton(await lines(x, app))); i++) { // from the start line: Exit, Back, Garage
    let hit = false;
    for (const b of ["Garage", "Back", "Exit"]) if ((hit = await pressed(x, app, b).catch(() => false))) break;
    if (!hit) { const why = await exitSeen(x, app); log(`race: no button to the garage; ${why ?? "Exit pressed from the picture"}`); }
    await wait(POLL_MS * 2);
  }
  if (!button) { log(`race: the garage of PolyTrack did not open in ${app}`); return false; }
  if (!shows(button)) {
    await click(x, app, numbered(button));
    const field = await until((p) => { const at = p.findIndex((l) => /^\d+ heading Profile$/.test(l)); return at < 0 ? null : p.slice(at).find((l) => /^\d+ text field/.test(l)); });
    if (!field) return false;
    await click(x, app, numbered(field)); await x.key(app, "cmd+a"); await x.type(app, name);
    if (!await until((p) => p.some((l) => /^\d+ text field/.test(l) && l.endsWith(`Value: ${name}`)))) return false;
    if (!await pressed(x, app, "Confirm")) return false;
    // The garage's own Save asks once more on the profile page: only after that one does the game keep the name.
    for (let i = 0; i < 3; i++) { await wait(POLL_MS * 2); if (!await pressed(x, app, "Save")) return false; await wait(POLL_MS * 2); if (!(await lines(x, app)).some((l) => /^\d+ heading Profile$/.test(l))) break; await pressed(x, app, "Save"); await wait(POLL_MS * 2); if (shows(nameButton(await lines(x, app)))) break; }
    if (!await until((p) => shows(nameButton(p)))) return false;
  }
  await pressed(x, app, "Exit");
  await wait(POLL_MS * 2);
  return true;
}
