// Games that Jarvis plays by itself for minutes (2048, a race), and drawings. They are instant actions without the AI, but not over in a moment: words said meanwhile
// must not wait for their end (Solomon, 30 Dec 2026: "whenever jarvis is working on 2048 it never listens to anything else which i am talking about").
// "Stop" ends one at once, a question is answered beside it, its goal can be changed, and a new task pauses it and is done.
import { haltsNow } from "./halt.js";
import { answerTo, tellAside } from "./aside.js";
import { changeDrawing, drawingNow, sure, wantsChange } from "../drawing/change.js";
import { styleWish } from "../drawing/style.js";
import { againCall } from "../drawing/again.js";
import { howAsked, howDrawn } from "../drawing/how.js";

const LONG = new Set(["tiles", "race", "draw_picture"]);
/** What needs neither the keys nor the window in front: a game goes on beside it. */
const beside = (c) => c.name === "mac_settings" || c.name === "calculate" || (c.name === "mac" && /^(?:brightness|night_shift|wifi|bluetooth|focus|music|screenshot)$/.test(c.args?.do ?? ""));
/** A drawing takes neither the keys nor the pointer, and its window may lie behind others: apps, pages and music open beside it. */
const besideDrawing = (c) => beside(c) || ["open_app", "show_app", "in_front", "web_go", "web_there"].includes(c.name);
const goesOn = (run, calls) => !!calls && calls.every(run?.long?.name === "draw_picture" ? besideDrawing : beside);
const KEEP_MS = 30 * 60_000, LOOK_MS = 400, OFFER_MS = 10 * 60_000;
const plain = (text) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/^\s*(?:(?:hey )?jarvis |please |now |ok(?:ay)? )+/, "").replace(/(?: please| jarvis| now)+\s*$/, "").replace(/\s+/g, " ").trim();
const GAME = String.raw`(?:the |this |my )?(?:game|race|driving|playing|2048|poly ?track|drawing|painting|picture|sketch)`;
const ENDS = new RegExp(`^(?:stop|pause|end|quit|cancel)(?: playing| driving| drawing| painting| sketching)?(?: ${GAME})?$`), RESUMES = new RegExp(`^(?:go on|continue|carry on|resume|keep going|keep playing|play on|keep drawing|keep painting|draw on|finish)(?: (?:with )?${GAME})?$`);
const GOAL = /\b(?:until|till|up to|to|reach|get)\b\D*([\d][\d ,.-]*)/, TILES = ["512", "1024", "2048", "4096", "8192", "16384", "32768", "65536"], FAR = /\b(?:as far as|until (?:the end|it'?s over|you lose))\b/, FASTER = /^(?:(?:go|play|drive|draw|paint|a bit|much) )*(?:faster|quicker|speed (?:it )?up)$/;

export const isLong = (calls) => !!calls?.some((c) => LONG.has(c.name));
/** The first long call of a plan, or null (instant.js puts it on the run as `long`). */
export const longIn = (plan) => plan?.rounds?.flat().find((c) => LONG.has(c.name)) ?? null;
/** The game that runs now, or null. */
export const longNow = (runs) => { const r = runs?.active; return r?.long && !r.result && !r.stopped ? r : null; };

/** The tile that is meant: a number is easily heard with a digit missing ("play until 89-2", 30 Dec 2026). */
function tileIn(words) {
  const n = GOAL.exec(words)?.[1].replace(/\D/g, "");
  if (!n) return null;
  const less = (t) => [...t].some((_, i) => t.slice(0, i) + t.slice(i + 1) === n);
  return Number(TILES.find((t) => t === n) ?? TILES.find(less)) || null;
}

/** The time, a sum, the volume, while any other task is at work (31 Dec 2026: "What time is it?" and "Turn the volume down." ended a GeoGuessr game):
 * done beside it, and the task goes on. Returns the task, or null when the words are none of these. */
export function besideTask(runs, text, context, { plan, aside }) {
  const run = runs?.active;
  if (!run || run.instant || run.long || run.result || run.stopped || typeof text !== "string") return null;
  const own = plan(text); // no calls at all: only an answer (the time, a sum)
  if (!own || !own.rounds.flat().every(beside)) return null;
  runs.talkedAt = Date.now();
  const done = runs.live?.settle?.(text); // done while they spoke
  if (done && !done.agentRun && !done.rest) return run;
  return aside(runs, done?.rest && !done.agentRun ? done.rest : text, context) ? run : null;
}

const rest = (ms) => new Promise((ok) => { const t = setTimeout(ok, ms); t.unref?.(); });
async function end(runs, run) {
  runs.stop(run.id); // notes it as paused
  await run.closed?.catch?.(() => {});
}

/** The game pauses, because something else is done now (`calls`: only when they need the keys or the window). Afterwards one sentence says that it can go on. */
export async function pauseLong(runs, calls = null) {
  const run = longNow(runs);
  if (!run || goesOn(run, calls)) return false;
  await end(runs, run);
  void offer(runs, runs.paused, run);
  return true;
}
async function offer(runs, paused, run) {
  for (const late = Date.now() + OFFER_MS; Date.now() < late;) {
    await rest(LOOK_MS);
    if (runs.paused !== paused) return;
    const now = runs.active;
    if (now && now !== run && now.result && !now.stopped) return tellAside(runs, now, "", run.long.name === "draw_picture" ? "The drawing is paused. Say “go on” and I finish it." : "The game is paused. Say “go on” and I play on.");
  }
}

/** "Go on", after a game was stopped or paused: the words it was begun with, once. Else null. */
export function resumed(runs, text) {
  const p = runs.paused;
  if (!p || Date.now() - p.at > KEEP_MS || !RESUMES.test(plain(text))) return null;
  runs.paused = null;
  return p.words;
}
export const mayResume = (runs, text) => !!runs.paused && Date.now() - runs.paused.at <= KEEP_MS && RESUMES.test(plain(text));

/** Words during a game: what became of them ({ run }), or null when no game runs. `plan`: what Jarvis can do with them without the AI. */
export async function duringLong(runs, text, context, { plan, aside }) {
  const run = longNow(runs), words = plain(text);
  if (!run || typeof text !== "string" || !words) return null;
  runs.talkedAt = Date.now();
  if (haltsNow(text) || ENDS.test(words)) { runs.rt.log?.("game: told to stop"); void end(runs, run); return { run }; }
  if (RESUMES.test(words)) return { run };
  if (FASTER.test(words)) { tellAside(runs, run, text, run.long.name === "draw_picture" ? "This is as fast as the board takes my strokes." : "This is as fast as the game takes my keys."); return { run }; }
  const goal = run.long.name === "tiles" && runs.rt.tiles && (FAR.test(words) ? Infinity : tileIn(words));
  if (goal) { runs.rt.tiles.until = goal; run.instruction = Number.isFinite(goal) ? `play 2048 until ${goal}` : "play 2048 as far as you can"; tellAside(runs, run, text, Number.isFinite(goal) ? `I play on until ${goal}.` : "I play on until the game is over."); return { run }; }
  const drawn = run.long.name === "draw_picture" && howAsked(runs.rt, text);
  if (drawn) { tellAside(runs, run, text, howDrawn(drawn)); return { run }; }
  if (run.long.name === "draw_picture" && againCall(runs.rt, text)) { // "no, not that, draw it again": anew, from another photo
    await end(runs, run); runs.paused = null;
    return { run: await runs.start(text, { context, thread: "same", speak: run.speak }) };
  }
  if (run.long.name === "draw_picture" && styleWish(text) && drawingNow(runs.rt)) { // the same picture in another manner is a new drawing
    await end(runs, run); runs.paused = null;
    return { run: await runs.start(text, { context, thread: "same", speak: run.speak }) };
  }
  if (run.long.name === "draw_picture" && wantsChange(text) && drawingNow(runs.rt)) { // before all else: "make it brighter" is not the screen here
    tellAside(runs, run, text, sure(text));
    void changeDrawing(runs.rt, drawingNow(runs.rt), text, { say: (s) => { if (longNow(runs) === run) tellAside(runs, run, text, s); } });
    return { run };
  }
  const done = runs.live?.settle?.(text); // done while they spoke ("turn the volume down")
  if (done && !done.agentRun) { if (!done.rest) return { run }; text = done.rest; }
  const own = plan(text), calls = own?.rounds?.flat() ?? null;
  if (goesOn(run, calls) && aside(runs, text, context)) return { run }; // the time, a sum, the volume
  if (!own) {
    const answer = await answerTo(runs, run, text);
    if (run.result || run.stopped) return null; // it ended while the words were read: they go the usual way
    if (answer !== null) { if (answer) tellAside(runs, run, text, answer); return { run }; }
  }
  runs.rt.log?.(isLong(calls) ? "game: a new one takes over" : "game: paused for something else");
  if (isLong(calls)) { await end(runs, run); runs.paused = null; } else await pauseLong(runs);
  return { run: await runs.start(text, { context, thread: "same", speak: run.speak }) };
}
