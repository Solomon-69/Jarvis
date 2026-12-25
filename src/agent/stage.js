// The stage: with "work in front" on, the app a command-bar task works in is the one the user sees, as with a person at
// the keyboard (Solomon 2026-12-25). Opening an app brings it up, the first step in another app brings that one up, and
// a job done without the screen (a note, a folder, an event) is shown once it is done. Raising is best effort and never
// waited for longer than it takes, so a task is not slower for it. An app the user has moved away from is not brought
// back until the task goes on to another app. Tasks of outside MCP agents stay in the background.
// On when agent.front says so; without a setting, on for the service the app starts (OPENSKYDIVE_FRONT=1).
import { dirname } from "node:path";
import { homedir } from "node:os";
import { existsSync, statSync } from "node:fs";
import { execFile } from "node:child_process";
import { platform } from "../platform/index.js";
import { agentSettings } from "./settings.js";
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
    const at = full(args.action === "move" ? args.to : args.path);
    return at ? { app: "Finder", folder: at } : null;
  }
  return SHOWN_IN[name] ? { app: SHOWN_IN[name] } : null;
}

const quiet = (cmd, args, run) => new Promise((ok) => run(cmd, args, { timeout: 8000 }, (e) => ok(!e)));
const NOTE = "function run([id]) { const n = Application('Notes'); n.notes.byId(id).show(); n.activate(); }";

/** How long the pointer takes over `d` points: quick for a hop, never slow (RealPointer.travel). */
export const travelMs = (d) => (d < 3 ? 0 : Math.round(160 + Math.min(260, d * 0.32)));

export class Stage {
  constructor(rt, { on = worksInFront(rt), run = execFile, raise, hands = theHands } = {}) {
    Object.assign(this, { rt, on, run, hands, app: null, last: Promise.resolve() });
    this.raise = raise ?? ((app) => quiet("open", /^[\w-]+(\.[\w-]+)+$/.test(app) ? ["-b", app] : ["-a", app], run));
  }

  /** Before a step in `app`: brings it up when the task was working elsewhere. */
  async enter(app) {
    const name = String(app ?? "").trim();
    if (!this.on || !name || this.app === name.toLowerCase()) return false;
    this.app = name.toLowerCase();
    // The person is busy, or went to an app of their own a moment ago: the work goes on behind it.
    if (this.hands.apart) return false;
    return this.raise(name);
  }

  /**
   * The pointer is on its way to a target the user watches: the action waits until it is there, so a click is seen where it
   * lands. The app (RealPointer.swift) takes the same time for the same distance.
   */
  async travel(ev, wait = (ms) => new Promise((ok) => setTimeout(ok, ms))) {
    if (!this.on || !ev?.point || !/click/.test(ev.action ?? "")) return 0; // typing and filling need no journey
    const [x, y] = ev.point, d = this.at ? Math.hypot(x - this.at[0], y - this.at[1]) : 700;
    this.at = [x, y];
    const ms = travelMs(d);
    if (ms) await wait(ms);
    return ms;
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
    await this.hands.free();
    return asked || !this.hands.apart;
  }

  /** `app` was opened in front already. */
  is(app) { this.app = String(app ?? "").toLowerCase(); }

  /** After a direct tool: shows what it made or looked at. Not waited for; in the order the tools ran. */
  show(name, args, out) {
    const at = this.on ? showsAt(name, args, out) : null;
    if (!at) return false;
    this.last = this.last.then(async () => {
      this.app = at.app.toLowerCase();
      if (this.hands.apart) return false;
      if (at.note) return (await quiet("osascript", ["-l", "JavaScript", "-e", NOTE, at.note], this.run)) || this.raise(at.app);
      if (at.folder) {
        const dir = existsSync(at.folder) && !statSync(at.folder).isDirectory() ? dirname(at.folder) : at.folder;
        return quiet("open", [dir], this.run);
      }
      return this.raise(at.app);
    }).catch(() => false);
    return true;
  }
}

/** The run's stage, made on first use. */
export const stageOf = (run) => (run.stage ??= new Stage(run.rt));
