// The stage: with "work in front" on, the app a command-bar task works in is the one the user sees, as with a person at
// the keyboard. Opening an app brings it up, the first step in another app brings that one up, and
// a job done without the screen (a note, a folder, an event) is shown once it is done. Raising is best effort and never
// waited for longer than it takes, so a task is not slower for it. An app the user has moved away from is not brought
// back until the task goes on to another app. Tasks of outside MCP agents stay in the background.
// On when agent.front says so; without a setting, on for the service the app starts (OPENSKYDIVE_FRONT=1).
import { openTarget } from "../platform/newest.js";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { existsSync, statSync } from "node:fs";
import { execFile } from "node:child_process";
import { platform } from "../platform/index.js";
import { agentSettings } from "./settings.js";
import { tidyOf } from "./tidy.js"; import { clearStageOf } from "./clear-stage.js"; import { heardText } from "../rules/index.js"; import { openedOf, watched } from "./opened.js";
import { hands as theHands } from "../hands.js";

export function worksInFront(rt, env = process.env, os = platform.name) {
  if (os !== "darwin") return false;
  let set;
  try { set = agentSettings(rt).front; } catch { set = undefined; }
  return typeof set === "boolean" ? set : env.OPENSKYDIVE_FRONT === "1";
}

// What a direct tool worked on: the app that shows it.
const SHOWN_IN = { new_note: "Notes", notes: "Notes", calendar: "Calendar", reminders: "Reminders", numbers: "Numbers", pages: "Pages",
  textedit: "TextEdit", keynote: "Keynote", quicktime: "QuickTime Player" };
const FOLDER_ACTIONS = new Set(["list", "move", "make_folder", "rename", "rename_all"]);
const full = (p, home = homedir()) => (p ? String(p).replace(/^~(?=\/|$)/, home) : null);

/** Where the result of a direct tool can be seen: {app}, {note}, {folder}, or null for one with nothing to show. */
export function showsAt(name, args = {}, out = {}) {
  if (String(out.text ?? "").startsWith("error")) return null;
  if (name === "new_note" && out.id) return { app: "Notes", note: out.id };
  if (name === "notes" && out.id) return { app: "Notes", note: out.id };
  if (name === "mac_settings") return args.page ? { app: "System Settings" } : null;
  if (name === "files") {
    if (!FOLDER_ACTIONS.has(args.action)) return null;
    const at = full(args.action === "move" ? args.to : args.path ?? /(~?\/[^\n]+?) is made/.exec(out.text ?? "")?.[1]); // "a folder called X in Documents" has no path, only the answer has
    return at ? { app: "Finder", folder: at } : null;
  }
  return SHOWN_IN[name] ? { app: SHOWN_IN[name] } : null;
}

const SIDE_BY_SIDE = 3, PLACED_MS = 1500;
const quiet = (cmd, args, run) => new Promise((ok) => run(cmd, args, { timeout: 8000 }, (e) => ok(!e)));
const NOTE = "function run([id]) { const n = Application('Notes'); n.notes.byId(id).show(); n.activate(); }";

export class Stage {
  constructor(rt, { on = worksInFront(rt), run = execFile, raise, hands = theHands } = {}) {
    Object.assign(this, { rt, on, run, hands, app: null, last: Promise.resolve() });
    this.raise = raise ?? ((app) => quiet("open", openTarget(app), run));
  }

  /** Before a step in `app`: brings it up when the task was working elsewhere. */
  async enter(app) {
    const name = String(app ?? "").trim();
    if (this.on && name) this.hands.unseen?.worked({ app: name });
    if (!this.on || !name || this.app === name.toLowerCase()) return false;
    this.app = this.hands.work = name.toLowerCase();
    // The person is busy, or went to an app of their own a moment ago: the work goes on behind it.
    if (this.hands.apart) return false;
    tidyOf(this.rt).opened(name);
    return this.raise(name);
  }

  /** Before parts that run at the same time: their apps are seen beside each other. `fixed`: a step names a place in a window by numbers, so no window may move now. */
  async together(names, { fixed = false } = {}) {
    const apps = [...new Map(names.map((a) => String(a ?? "").trim()).filter(Boolean).map((a) => [a.toLowerCase(), a])).values()];
    if (!this.on || apps.length < 2) return apps.length ? this.enter(apps[0]) : false;
    for (const app of apps) this.hands.unseen?.worked({ app });
    const key = apps.map((a) => a.toLowerCase()).sort().join("|");
    if (this.pairs === key && apps.some((a) => a.toLowerCase() === this.app)) return false; // they stand already
    this.pairs = key; this.app = this.hands.work = apps.at(-1).toLowerCase();
    if (this.hands.apart) return false;
    await this.clear(apps);
    for (const app of apps) await this.raise(app);
    const tidy = this.tidy ?? tidyOf(this.rt);
    if (!fixed && apps.length <= SIDE_BY_SIDE && tidy.pair) await Promise.race([tidy.pair(...apps).catch(() => null), new Promise((ok) => setTimeout(ok, PLACED_MS).unref())]);
    return true;
  }

  /** How a web page opens (weblink.js openWeb): in the browser in front, or as before without the stage. */
  web(app) {
    if (!this.on || this.hands.apart) return {};
    this.is(app);
    return { background: async () => null, open: (a, o) => platform.openApp(a, { ...o, front: true }) };
  }

  /** Whether an app that is opened now comes to the front: not while the person has their hands on the Mac, nor, unless it was asked for, over an app they went to themselves. */
  async bring(asked = false) {
    if (!this.on) return asked;
    if (this.hands.unseen) return false; // out of sight: also when the agent asks for the front
    await this.hands.pause();
    return asked || !this.hands.apart;
  }

  /** `app` was opened in front already. */
  is(app) { if (this.on && app) this.hands.unseen?.worked({ app: String(app) }); this.app = String(app ?? "").toLowerCase(); if (this.app) this.hands.work = this.app; if (this.on && !this.hands.apart) tidyOf(this.rt).opened(app); }

  /** After a direct tool: shows what it made or looked at. Not waited for; in the order the tools ran. */
  show(name, args, out) {
    const at = this.on ? showsAt(name, args, out) : null;
    if (!at) return false;
    this.hands.unseen?.worked(at);
    this.last = this.last.then(async () => {
      this.app = at.app.toLowerCase();
      return this.hands.apart ? false : this.bringPlace(at);
    }).catch(() => false);
    return true;
  }

  /** The screen is made free for these apps together. */
  async clear(apps) { return clearStageOf(this.rt).for(apps, heardText() || "show me what you did").catch(() => false); }

  /** Brings up what `at` names: a note, a folder, or an app. */
  async bringPlace(at, { clear = true } = {}) {
    // Something new on the desktop is seen on the desktop itself, with nothing before it.
    if (clear && at.folder && dirname(at.folder) === join(homedir(), "Desktop")) { if (await clearStageOf(this.rt).for(null, heardText())) return true; }
    else if (clear) void clearStageOf(this.rt).for(at.app, heardText());
    if (at.note) return (await quiet("osascript", ["-l", "JavaScript", "-e", NOTE, at.note], this.run)) || this.raise(at.app);
    if (at.folder) {
      const dir = existsSync(at.folder) && !statSync(at.folder).isDirectory() ? dirname(at.folder) : at.folder;
      const r = typeof this.rt?.executor?.op === "function" ? await this.rt.executor.op("showfolder", { path: dir }, 4000).catch(() => null) : null; // one window for all its folders
      if (r?.window) openedOf(this.rt).made({ window: r.window });
      return (r && !r.error) || watched(this.rt, "show", { app: "Finder" }, () => quiet("open", [dir], this.run));
    }
    return this.raise(at.app);
  }
}

/** The run's stage, made on first use. */
export const stageOf = (run) => (run.stage ??= new Stage(run.rt));
