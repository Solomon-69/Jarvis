// When a page has just been opened, its pop-ups are cleared by itself: at once those that are there, and for some seconds more, beside the
// work that goes on, those that come late. The words the user said decide what is left alone: "sign up for the newsletter" wants its window.
import { clearPopups } from "./clear.js";
import { isPage, wayOut } from "./page.js";

const FIRST_MS = 0, // looked at once; what comes later is caught by the watch below, or in what the agent reads next
  LATE_MS = 9000, LATE_EVERY = 900, ALL_MS = 4000;
const WANTED = /\b(?:sign|log)(?:ging|ning)?[ -]?(?:in|up|on)\b|\baccount\b|\bsubscri|\bnewsletter|\bcookies?\b|\bconnexion|connecte|inscri|abonne|\bcompte\b|anmeld|iniciar sesi/i;
const WALL = "A question that can only be accepted or paid covers this page, so the user sees only that, not what you can read. To show something, open the same thing on another site at once, and look for no way round it; never say the page is there to read.";
const note = (r) => (r.done.length ? ` Cleared from the page by itself: ${r.done.join("; ")}.` : "") + (r.stuck ? ` Still open over the page: ${r.stuck}. ${WALL}` : "");
/** Once a step of the task wants the browser, this looks no further and presses nothing (lanes.js, aside). */
const held = (x, app, lane) => ({ press: (index) => { if (lane?.yielded) throw new Error("left for the task"); return x.click(app, index); } });
const watching = new Map(); // app -> the watch that goes on, one for each browser

/**
 * Clears the pop-ups of the page just opened in `app`; the result's extra words, or "". `run(fn)` runs fn in the app's own lane; `alone`:
 * opening it was the whole task, so no agent opens windows of the page meanwhile.
 */
export async function afterOpen(rt, app, { said = [], run = (fn) => rt.run(fn, { reset: false, app, aside: true, label: `Jarvis page pop-ups ${app}` }), firstMs = FIRST_MS, lateMs = LATE_MS, every = LATE_EVERY, alone = false } = {}) {
  const x = rt.engine?.x;
  if (typeof x?.ax !== "function" || typeof x.click !== "function") return "";
  const only = WANTED.test(said.join(" ")) ? "cookies" : "", log = (m) => rt.log?.(m);
  try {
    const first = await run((lane) => clearPopups(x, app, { quietMs: firstMs, only, log, ...held(x, app, lane) }));
    const mine = {}, from = Date.now(), end = from + lateMs;
    watching.set(app, mine);
    const next = () => { const t = setTimeout(late, every); t.unref?.(); };
    // Later on only cookie questions: by then the agent or the user may have opened a window of the page.
    const late = async () => {
      if (watching.get(app) !== mine) return;
      try { await run((lane) => clearPopups(x, app, { only: alone && Date.now() - from < ALL_MS ? only : "cookies", log, ...held(x, app, lane) })); } catch (e) { log(`popups: ${app}: ${e.message}`); }
      if (Date.now() < end) next(); else watching.delete(app);
    };
    next();
    return note(first);
  } catch (e) { log(`popups: ${app}: ${e.message}`); return ""; }
}

/** A cookie question in what an agent has just read (`text`, a tree) is cleared; true when the page should be read again. */
export async function clearInResult(rt, app, text, { run = (fn) => rt.run(fn, { reset: false, app, label: `Jarvis page pop-ups ${app}` }) } = {}) {
  const x = rt.engine?.x, way = isPage(text) ? wayOut(text, { only: "cookies" }) : null;
  if (!way || way.stuck || typeof x?.click !== "function") return false;
  try { return (await run(() => clearPopups(x, app, { only: "cookies", log: (m) => rt.log?.(m) }))).done.length > 0; } catch (e) { rt.log?.(`popups: ${app}: ${e.message}`); return false; }
}

/** Words for the agent when a question with no free way out ("accept or pay") lies over the page it has just read: the user sees only that. */
export const wallIn = (text) => (isPage(text) && wayOut(text, { only: "cookies" })?.stuck
  ? WALL : "");
