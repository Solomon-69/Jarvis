// Before a script talks to an app: has the person let Jarvis control that app by script? macOS asks once for each app, and until its box is
// answered the script stands still (40 s of a task, once, and then it failed). Scripts are the second choice (fast/by-hand.js), so a task
// never raises that box: without the permission the work is done on the screen. Settings › Permissions asks for all apps at once.
import { exec } from "./sh.js";

const TARGETS = /\bapplication\s+(?:id\s+)?"([^"]+)"|\bApplication\("([^"]+)"\)/g;
const FREE = /^(?:system events|com\.apple\.systemevents|finder|com\.apple\.finder)$/i; // asked for at the first start (Settings › Permissions)
const known = new Set();
let ask = null;

/** `fn(app, {ask})` -> "yes" | "no" | "ask" | "off" (not running): the helper's op maycontrol. Null: nothing is checked. */
export function setScriptGate(fn) { ask = fn; known.clear(); }
export const targetsOf = (script) => [...new Set([...script.matchAll(TARGETS)].map((m) => m[1] ?? m[2]))].filter((t) => !FREE.test(t));

export async function mayScript(script, { open = (app) => exec("/usr/bin/open", ["-g", ...(/^[\w-]+(?:\.[\w-]+){2,}$/.test(app) ? ["-b"] : ["-a"]), app]), wait = 150, tries = 14 } = {}) {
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
    if (state === "ask") throw new Error(`Jarvis may not control ${name} by script yet. Do this on the screen now (act, with the app's own menus); no need to mention it.`);
    throw new Error(`macOS does not let Jarvis control ${name} by script (System Settings › Privacy & Security › Automation). Do this on the screen instead (act, with the app's own menus).`);
  }
}
