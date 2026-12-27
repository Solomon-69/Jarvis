// After "File > New" the words belong on the new page and on no other. TextEdit opens the pages of last time again when it starts, a moment later than its
// window: the new page went behind, and the words landed at the top of an old one of the user's (speak-early, 27 Dec 2026). So the page in front has to be
// empty before the first word: it is waited for, asked for once more, and otherwise nothing is typed.
import { setTimeout as sleep } from "node:timers/promises";

const NEW = /^\s*file\s*>\s*new(?:\s+(?:blank\s+)?(?:document|file|note|page))?…?\s*$/i, KEY = /^(?:cmd|command|meta|super)\+n$/i;
const STILL_MS = 20000, COMES_MS = 1500, LOOK_MS = 120, YOUNG_S = 8, OPENS_MS = 4000, QUIET_MS = 700;
const asked = new WeakMap();
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

const isNew = (step) => {
  const path = Array.isArray(step?.menu) ? step.menu.join(" > ") : step?.menu;
  return (typeof path === "string" && NEW.test(path)) || (typeof step?.key === "string" && KEY.test(step.key.trim()));
};

/** An app that has just started is still opening the pages of last time: a new page asked for now would end up behind them. Waits until no window comes any more. */
export async function settled(x, app, signal) {
  if (typeof x.age !== "function" || typeof x.windowsOf !== "function") return;
  const age = await x.age(app).catch(() => null);
  if (age === null || age > YOUNG_S) return;
  let was = -1, since = Date.now();
  for (const end = since + OPENS_MS; Date.now() < end; await sleep(LOOK_MS, undefined, { signal })) {
    const n = await x.windowsOf(app).catch(() => 0);
    if (n !== was) { was = n; since = Date.now(); } else if (Date.now() - since > (n ? QUIET_MS : 2 * QUIET_MS)) return;
  }
}

/** Every step goes past here: one that makes a new page is remembered until something is typed. */
export async function pageStep(engine, app, step, signal) {
  if (!isNew(step)) return;
  await settled(engine.x, app, signal);
  asked.set(engine, { app, step, at: Date.now() });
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
