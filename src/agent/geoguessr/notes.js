// What was seen and thought in a round of GeoGuessr, written down while it is played: "Why didn't you get 5,000?" is answered from these notes and
// from nothing else (Solomon, 29 Dec 2026: "my pin wasn't in the right place" is no answer). Kept in <state>/geoguessr-rounds/: one file a round
// with its pictures, the last 60.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { platform } from "../../platform/index.js";
import { causeIn, keepCause } from "./rules.js";

const KEPT = 60, FULL = 5000, RECENT_MS = 45 * 60_000, LONGEST = 700;
const DIR = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "geoguessr-rounds");
const open = new WeakMap();
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, LONGEST);

/** Pictures only make sense beside their round, so all files of one begin with its id. */
function tidy(dir) {
  const ids = [...new Set(readdirSync(dir).map((f) => f.split(".")[0]))].sort();
  for (const id of ids.slice(0, -KEPT)) for (const f of readdirSync(dir).filter((f) => f.startsWith(`${id}.`))) rmSync(join(dir, f), { force: true });
}
function save(note) {
  try { mkdirSync(DIR(), { recursive: true }); writeFileSync(join(DIR(), `${note.id}.json`), JSON.stringify(note, null, 1)); } catch { /* the game goes on without its notes */ }
}
function keep(note, name, picture) {
  if (!picture?.data) return;
  try { mkdirSync(DIR(), { recursive: true }); const file = `${note.id}.${name}.jpg`; writeFileSync(join(DIR(), file), picture.data); note.pictures.push(file); } catch { /* as above */ }
}

/** A round is open: `pictures` as they were shown; `map` only with the first round of a game. */
export function beginNotes(x, { map = null, exact = false, pictures = [] } = {}, now = Date.now()) {
  const before = open.get(x), n = before && !map && now - before.at < RECENT_MS ? before.round % 5 + 1 : 1;
  const note = { id: String(now), at: now, map: map ?? before?.map ?? null, round: n, exact, thoughts: [], pictures: [] };
  pictures.slice(0, 3).forEach((p, i) => keep(note, `seen${i + 1}`, p));
  if (pictures.length >= 6) pictures.slice(3, 6).forEach((p, i) => keep(note, `further${i + 1}`, p)); // further along the road: a later test of the judgement needs what the round really showed
  open.set(x, note);
  save(note);
  try { tidy(DIR()); } catch { /* nothing kept yet */ }
  return note;
}
export const notesOf = (x) => open.get(x) ?? null;

/** What a step says it saw and concluded. */
export function think(x, { because, best, within, did } = {}, now = Date.now()) {
  const note = open.get(x), text = clean(because);
  if (!note || note.points !== undefined || (!text && !best)) return;
  if (note.thoughts.at(-1)?.because === text && !best) return;
  note.thoughts.push({ s: Math.round((now - note.at) / 1000), ...(text && { because: text }), ...(best && { best }), ...(within !== undefined && { within }), ...(did && { did }) });
  save(note);
}

const KM = 111.2;
/** "132 km", "9 m", "1,881 km", in kilometres; null when the page did not say. */
export function kmOf(distance) {
  const m = /([\d.,]+)\s*(km|m|mi|miles|yd|ft)\b/i.exec(String(distance ?? ""));
  return m ? Number(m[1].replace(/,/g, "")) * ({ m: 0.001, mi: 1.609, miles: 1.609, yd: 0.000914, ft: 0.000305 }[m[2].toLowerCase()] ?? 1) : null;
}
/** The true place is read from how the page frames its result, which is up to 27 km off (29 Dec 2026: a pin 1 m away counted as 26 km). The page names
 *  the distance exactly: so the place is put at that distance, in the direction that was read. */
export function atDistance(pin, truth, distance) {
  const km = kmOf(distance);
  if (!pin || !truth || km === null) return truth ?? null;
  const wide = Math.cos((pin[0] * Math.PI) / 180), north = (truth[0] - pin[0]) * KM, east = (truth[1] - pin[1]) * wide * KM, far = Math.hypot(north, east);
  if (!far || km > FAR_KM) return truth; // over half the earth a straight line is no measure
  return [pin[0] + (north * km) / far / KM, pin[1] + (east * km) / far / wide / KM].map((n) => Math.round(n * 1e4) / 1e4);
}
const FAR_KM = 1500;
/** The end of a round. `truth`: the real place as the page shows it after the guess. */
export function endNotes(x, { pin, points, distance, truth, picture, byClock } = {}, now = Date.now()) {
  const note = open.get(x);
  if (!note || note.points !== undefined) return null;
  Object.assign(note, { pin, points: Number(String(points ?? "").replace(/\D/g, "")) || 0, distance: distance ?? null, truth: atDistance(pin, truth, distance), took: Math.round((now - note.at) / 1000), ...(byClock && { byClock: true }) });
  keep(note, "result", picture);
  save(note);
  return note;
}
export function lessonOf(note, text) { note.lesson = clean(text); save(note); }

/** The rounds on file, the newest last. */
export function savedRounds() {
  try { return readdirSync(DIR()).filter((f) => /^\d+\.json$/.test(f)).sort().flatMap((f) => { try { return [JSON.parse(readFileSync(join(DIR(), f), "utf8"))]; } catch { return []; } }); } catch { return []; }
}

const place = (p) => (p ? `${Number(p[0]).toFixed(3)}, ${Number(p[1]).toFixed(3)}` : "unknown");
/** A round as the one who talks reads it. */
export function noteText(note) {
  const over = note.points !== undefined;
  return [
    `Round ${note.round}${note.map ? ` on ${note.map}` : ""}, ${over ? `finished ${new Date(note.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "still open"}:`,
    ...(note.thoughts.length ? note.thoughts.map((t) => `after ${t.s} s: ${t.because ?? "(no reason written down)"}${t.best ? ` | best guess then ${place(t.best)}` : ""}${t.within !== undefined ? `, sure within ${t.within} km` : ""}`) : ["No reason was written down during this round."]),
    over ? `Guessed ${place(note.pin)}${note.byClock ? ", given by the clock because the time was up" : ""}: ${note.points} points, ${note.distance ?? "an unknown distance"} away; the true place was near ${place(note.truth)}.` : "",
    note.lesson ? `Looked back on right after the round: ${note.lesson}` : "",
  ].filter(Boolean).join("\n");
}

const WHY = /\b(?:why|how come|what made you|what went wrong|what did you (?:miss|see|think|get wrong)|reason|pourquoi|warum|por qu[eé])\b/i;
const OF_ROUND = /\b(?:5[,. ]?000|5k|five thousand|full (?:points|score)|perfect|guess\w*|pin(?:ned)?|points?|score|rounds?|place|spot|country|region|there|wrong|miss(?:ed)?|far (?:off|away)|geo ?guess\w*)\b/i;
/** "Walk me through that round" asks the same of a round that is over; with "as you go" or "play" it is about the one to come (styles.js). */
const THROUGH = /\b(?:(?:walk|talk|take|run) me through|how did you (?:know|figure|work|get|find|tell|decide)|explain|what gave (?:it|that) away)\b/i, TO_COME = /\b(?:as|while|when) (?:you|we)\b|\b(?:play|start|open|begin|next|every|each)\b/i;
export const walksBack = (words) => THROUGH.test(String(words ?? "")) && !TO_COME.test(String(words ?? "")) && OF_ROUND.test(String(words ?? ""));
export const asksWhy = (words) => WHY.test(String(words ?? "")) && OF_ROUND.test(String(words ?? "")) || walksBack(words);
/** The same when no game is open: the words themselves have to be about one ("why is this score wrong?" may be about a table). */
export const asksWhyLater = (words) => asksWhy(words) && /\b(?:5[,. ]?000|5k|five thousand|full points|guess\w*|pin(?:ned)?|rounds?|geo ?guess\w*)\b/i.test(String(words));

/** Which round a question is about: the one it names, the open one, or the last one that was not full. */
export function roundAsked(words, { rounds = savedRounds(), now = Date.now() } = {}) {
  const t = String(words ?? "").toLowerCase(), recent = rounds.filter((r) => now - r.at < RECENT_MS || /\bgeo ?guess/.test(t));
  const named = /\bround (?:number )?(\d|one|two|three|four|five)\b|\b(first|second|third|fourth|fifth) round\b/.exec(t);
  if (named) { const n = Number(named[1]) || ["one", "two", "three", "four", "five"].indexOf(named[1]) + 1 || ["first", "second", "third", "fourth", "fifth"].indexOf(named[2]) + 1; return recent.findLast((r) => r.round === n) ?? null; }
  const short = /5[,. ]?000|5k|five thousand|full|perfect/.test(t), over = recent.filter((r) => r.points !== undefined);
  if (short && walksBack(t)) return over.findLast((r) => r.points >= FULL) ?? recent.at(-1) ?? null; // "how did you get 5,000?"
  return (short ? over.findLast((r) => r.points < FULL) : recent.at(-1)) ?? recent.at(-1) ?? null;
}

export const HOW = "\n(Answer from the notes of the round alone, as what you yourself saw and thought, in two or three short sentences, up to 60 words: the clue you relied on and what you took it to mean; what you missed or mixed up and where the place really was; what you do differently next time. Name places, not coordinates. If the notes give no clue, say that you have no notes of what you relied on. Invent nothing. Never WORK here.)";
export const NO_NOTES = "I have no notes of that round, so I can't say what I relied on.";

/** The answer to such a question by the one who talks; null when it is no such question. */
export async function answerWhy(talker, words, { rounds, now } = {}) {
  const note = roundAsked(words, { rounds, now });
  if (!note) return NO_NOTES;
  const said = await talker?.ask?.(words + HOW, noteText(note)).catch(() => null);
  return said && !/^(?:WORK|NOTHING)\b/.test(said) ? said : note.lesson || (note.thoughts.findLast((t) => t.because)?.because ? `I went by this: ${note.thoughts.findLast((t) => t.because).because}` : NO_NOTES);
}

const LESSON = "My pin stood exactly where I meant it: never explain a miss by a pin that was misplaced or by numbers mixed up; what was wrong was the place I had in mind. The round is over; look back on it for your own notes. In at most three short sentences, as \"I\": which clue I relied on and what I took it to mean (only what the notes say), what the pictures show that I missed or mixed up, where the true place is (the last picture is the map of the result: my pin and the flag at the true place; name the nearest town or region), and what I do differently next time. If the notes name no clue, say so. Invent nothing. Never WORK. "
  + "Then a last line of its own, for later rounds: CAUSE missed, misread, mixed or nothing (a clue not seen; seen and taken for something else; two regions that look alike; nothing there to tell) | TOOK the country I had in mind, or its state or province when the country was right | WAS the same for where it is | CLUE from what you know of the two, not from these pictures: what a street picture shows in one and not in the other (relief, plants, houses, signs, plates, area codes), at most 15 words; none only when WAS is the same as TOOK. Plain names of countries, states and provinces only, without \"eastern\" or \"near\", never a town, a road or numbers of a place.";
/** Right after a round that was not full: what it teaches, written beside the next round. */
export async function lookBack(talker, note, pictures, log = () => {}) {
  if (!talker?.ask || !note || note.points >= FULL) return null;
  const said = await talker.ask(LESSON, noteText(note), pictures.filter(Boolean)).catch(() => null);
  if (!said || /^(?:WORK|NOTHING)\b/.test(said)) return null;
  const { lesson, cause } = causeIn(said);
  if (cause) { note.cause = cause; keepCause(note.id, cause); }
  lessonOf(note, lesson);
  log(`geo: round ${note.round} looked back on`);
  return lesson;
}
