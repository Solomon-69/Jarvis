// Before a script talks to an app: has the person let Jarvis control that app by script? macOS asks once for each app, and until its box is
// answered the script stands still (40 s of a task, once, and then it failed). A task
// never raises that box: without the permission the work is done on the screen. Settings › Permissions asks for all apps at once.
import { newestOf, openTarget } from "../../platform/newest.js";
import { exec } from "./sh.js";

const TARGETS = /\bapplication\s+(?:id\s+)?"([^"]+)"|\bApplication\("([^"]+)"\)/g;
const known = new Set();
let ask = null;

/** `fn(app, {ask})` -> "yes" | "no" | "ask" | "off" (not running): the helper's op maycontrol. Null: nothing is checked. */
export function setScriptGate(fn) { ask = fn; known.clear(); }
export const targetsOf = (script) => [...new Set([...script.matchAll(TARGETS)].map((m) => newestOf(m[1] ?? m[2])?.id ?? m[1] ?? m[2]))];

/** Whether a script may talk to this app now, without a question to anybody. False when it is not known. */
export async function mayNow(app) {
  const id = newestOf(app)?.id ?? app;
  if (!ask || known.has(id)) return known.has(id);
  const state = await ask(id, { ask: false }).catch(() => "no");
  if (state === "yes") known.add(id);
  return state === "yes";
}

/** The error of an app that may not be scripted: whoever has another way takes it. */
const refused = (words) => Object.assign(new Error(words), { code: NO_SCRIPT });
export const NO_SCRIPT = "NO_SCRIPT";

export async function mayScript(script, { open = (app) => exec("/usr/bin/open", ["-g", ...openTarget(app)]), wait = 150, tries = 14 } = {}) {
  if (!ask) return;
  for (const app of targetsOf(script)) {
    if (known.has(app)) continue;
    let state = await ask(app, { ask: false }).catch(() => "yes");
    if (state === "off") { // only a running app can be asked about
      const there = await open(app).then(() => true, () => false);
      for (let i = 0; there && state === "off" && i < tries; i++) { await new Promise((k) => setTimeout(k, wait)); state = await ask(app, { ask: false }).catch(() => "yes"); }
    }
    if (state === "yes" || state === "off") { if (state === "yes") known.add(app); continue; }
    const name = app.split(".").at(-1);
    if (state === "ask") throw refused(`Jarvis may not control ${name} by script yet. Do this on the screen now (act, with the app's own menus); no need to mention it.`);
    throw refused(`macOS does not let Jarvis control ${name} by script (System Settings › Privacy & Security › Automation). Do this on the screen instead (act, with the app's own menus).`);
  }
}
