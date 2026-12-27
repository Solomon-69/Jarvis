// After "File > New" the words belong on the new page and on no other. TextEdit opens the pages of last time again when it starts, a moment later than its
// window: the new page went behind, and the words landed at the top of an old one of the user's (speak-early, 27 Dec 2026). So the page in front has to be
// empty before the first word: it is waited for, asked for once more, and otherwise nothing is typed.
import { setTimeout as sleep } from "node:timers/promises";

const NEW = /^\s*file\s*>\s*new(?:\s+(?:blank\s+)?(?:document|file|note|page))?…?\s*$/i, KEY = /^(?:cmd|command|meta|super)\+n$/i;
const STILL_MS = 20000, COMES_MS = 1500, LOOK_MS = 120;
const asked = new WeakMap();
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** Every step goes past here: one that makes a new page is remembered until something is typed. */
export function pageStep(engine, app, step) {
  const path = Array.isArray(step?.menu) ? step.menu.join(" > ") : step?.menu;
  if ((typeof path === "string" && NEW.test(path)) || (typeof step?.key === "string" && KEY.test(step.key.trim()))) asked.set(engine, { app, step, at: Date.now() });
}

const holds = async (x, app) => (await x.probe(app).catch(() => null))?.empty === false;
async function emptied(x, app, signal) {
  for (const end = Date.now() + COMES_MS; ; await sleep(LOOK_MS, undefined, { signal })) {
    if (!await holds(x, app)) return true;
    if (Date.now() > end) return false;
  }
}

/** Before typing: throws when the page in front is not the new one that was asked for. */
export async function onNewPage(engine, app, signal) {
  const a = asked.get(engine);
  asked.delete(engine);
  if (!a || !same(a.app, app) || Date.now() - a.at > STILL_MS || typeof engine.x.probe !== "function") return;
  if (await emptied(engine.x, app, signal)) return;
  await engine.act(app, a.step, null, { signal });
  asked.delete(engine);
  if (await emptied(engine.x, app, signal)) return;
  throw new Error(`the page in front of ${app} already has words on it, so it is not the new one, and nothing was typed: look which page is in front, make a new one, then type`);
}
