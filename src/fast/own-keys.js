// Apple's own writing apps do nothing on cmd+End; there the end of the page is cmd+Down. A sentence meant for the end of a page was typed at its very
// top, above the title (28 Dec 2026). Word and browsers know cmd+End, so nothing changes there.
export const APPLE_PAGES = /^(?:textedit|notes|mail|stickies|pages)$/i;
// "cmd++" is the plus key with cmd; cut at each "+", nothing was left of it and "Bigger" failed (30 Dec 2026).
const plus = (step) => (typeof step?.key === "string" && /^(?:.+\+)?\+$/.test(step.key.trim()) ? { ...step, key: step.key.trim().replace(/\+$/, "plus") } : step);
export function ownKey(given, app) {
  const step = plus(given);
  if (fullKey(step)) return { menu: "View > Toggle Full Screen" };
  if (typeof step?.key !== "string" || !APPLE_PAGES.test(String(app ?? ""))) return step;
  const key = step.key.trim().replace(/^((?:(?:cmd|command|meta|ctrl|control|shift)\+)*)(home|end)$/i, (all, mods, end) =>
    (/cmd|command|meta|ctrl|control/i.test(mods) ? `${/shift/i.test(mods) ? "shift+" : ""}cmd+${/end/i.test(end) ? "down" : "up"}` : all));
  return key === step.key.trim() ? step : { ...step, key };
}

/** Full screen, asked for by its menu command or its key: true, false, "toggle", or null when the step is something else. */
const FULL_KEY = /^(?:(?:ctrl|control)\+(?:cmd|command)|(?:cmd|command)\+(?:ctrl|control))\+f$/i, FULL_MENU = /full ?screen$|plein écran$/i, LEAVES = /^(?:exit|leave|quitter|désactiver)/i;
export const fullKey = (step) => typeof step?.key === "string" && !(Number(step.repeat) > 1) && FULL_KEY.test(step.key.trim());
export const fullMenu = (path) => (path.length > 2 || !FULL_MENU.test(path.at(-1) ?? "") ? null : /^toggle/i.test(path.at(-1)) ? "toggle" : !LEAVES.test(path.at(-1)));
/** Does it and waits until the window has really stopped moving: a second wish sent 0.5 s after the first was lost, and Jarvis said "it is small again"
 *  while the window still filled the screen (30 Dec 2026). null: this window has no such switch, so the app's own command is used. */
export async function goFull(x, app, on) {
  if (typeof x.op !== "function") return null;
  const r = await x.op("fullscreen", on === "toggle" ? { app, toggle: true } : { app, on }, 8000).catch(() => null);
  if (r?.was !== undefined && r.ok === false) throw new Error(r.why);
  return r?.ok ? (r.on ? "the window fills the screen" : "the window is out of full screen") : null;
}
