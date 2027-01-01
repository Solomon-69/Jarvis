// Jarvis's native executor: talks to the macOS helper (native/) over JSON lines
// (docs/native-executor.md). Same methods as OpenSkydiveExecutor.
// The helper serves overlapping requests per app (`concurrent`), keyed by process (`laneKey`).
import { NativeClient, ConnectionLost } from "./native/client.js";
import { DEFAULT_SOCKET, findHelper, helperCandidates, launchHelper } from "./native/helper.js";
import { drawFront } from "./pen.js";
import { canvasClick } from "./canvas-click.js";
import { CdpBridge } from "./cdp.js";
import { AppNames } from "./native/apps.js";
import { scaleDown } from "./native/scale.js";
import { Quits, notRunning } from "./native/quits.js";
import { replaceStale } from "./native/fresh.js";
import { noteHelper, launchHint } from "./native/launch-status.js";
import { existsSync } from "node:fs"; import { join } from "node:path"; import { createHash } from "node:crypto";
import { platform } from "../platform/index.js";
import { hands } from "../hands.js";
import { actionResult, fromHelperReply } from "../action-result.js";
import { NativeInput } from "./native/input.js";
import { Unseen } from "../maps/unseen.js"; import { ageOf, nameOf } from "./native/age.js";

const READS = new Set(["ax", "frame", "hash", "window", "element"]);
const ACTIONS = new Set(["click", "type", "key", "keys", "hold", "keydown", "drag", "scroll", "menu"]);
const NO_LAUNCH = new Set(["pid", "reset", "quit"]);
const PID_TTL_MS = 10000;

// Where the time of a click goes: a file named time-ops in the state folder writes each step of the helper to the log.
const TIMED = existsSync(join(platform.stateDir(), "time-ops"));

/** The menu bar itself, told as a box of the program that draws it: 30 of 30 times it was the weather up there (1 Jan 2027). Its notices are banners and stay. */
export const menuBar = (p) => /^com\.apple\.menubaragent$/i.test(p.app ?? p.bundle ?? "") && p.kind !== "banner";

export class NativeExecutor extends NativeInput {
  constructor({ socket = DEFAULT_SOCKET, nativeApp, timeoutMs = 30000, launchWaitMs = 15000 } = {}, log = () => {}, deps = {}) {
    super();
    this.log = log;
    this.timeoutMs = timeoutMs;
    this.canDraw = deps.draw ?? platform.draw;
    this.pen = deps.pen ?? drawFront;
    this.fronts = new Map();
    this.unseen = new Unseen(); // what a game tells only to screen readers
    this.canvasClick = deps.canvasClick !== undefined ? deps.canvasClick : (platform.name === "darwin" ? canvasClick : null); // canvas-click.js
    this.sizes = new Map(); this.blanks = new Map(); // app -> size of the last frame; whether it was blank
    this.scales = new Map(); // app -> frame scale (DPI / 96), for CDP CSS pixel mapping
    this.windows = new Map(); // app -> window of the last frame captured ({x, y, width, height, id})
    this.cdp = deps.cdp !== undefined ? deps.cdp : (platform.name === "win32" ? new CdpBridge(log, { identify: (app) => this.op("pid", { app }, 1000) }) : null);
    this.names = deps.names ?? new AppNames();
    this.dumps = new Map(); this.captureIds = new Map(); // app -> last AX dump; last capture_id
    this.supportsTokens = true; this.taps = deps.taps ?? process.env.OPENSKYDIVE_FRONT === "1"; // only where the user sees the work
    this.scaleDown = deps.scaleDown ?? scaleDown;
    // Both helpers answer requests on different apps at once (per-process gesture locks inside).
    this.concurrent = deps.concurrent ?? true;
    this.pids = new Map(); // app name -> {key, at}
    // Both helpers quit an app (the Windows one closes its windows with WM_CLOSE).
    this.canQuit = deps.canQuit ?? true; this.quitEscape = deps.quitEscape ?? platform.name !== "win32"; // Escape retry: macOS only (quit.js)
    this.quits = deps.quits ?? new Quits();
    this.found = new Map(); this.lastActions = new Map(); // app -> Start menu id; last ActionResult
    this.findApp = deps.findApp ?? platform.findApp ?? null;
    this.client = deps.client ?? new NativeClient({
      path: socket, log, launchWaitMs,
      hint: () => launchHint(deps.host?.()), onLaunch: noteHelper, // #224: why a launch failed, for the error and /health
      // macOS: a helper older than its executable (the app was updated under it) is restarted.
      verify: deps.verify !== undefined ? deps.verify : (platform.name === "darwin" ? (c) => replaceStale(c, log) : null),
      launch: async () => {
        const app = (deps.findHelper ?? findHelper)(nativeApp);
        if (!app) throw new Error(`${platform.helperName} not found (looked in ${helperCandidates(nativeApp).join(", ")})`);
        this.log(`native: launching ${app}`);
        return (deps.launchHelper ?? ((p) => launchHelper(p, undefined, { socket })))(app);
      },
    });
  }

  // One op. Reads are retried once when the connection drops mid-call (the helper restarted);
  // actions are not, since the helper may already have performed them.
  /** One request to the helper. One that took long is noted: everything after it waited. */
  async op(op, args = {}, timeoutMs = this.timeoutMs) {
    const from = Date.now();
    try { return await this.ask(op, args, timeoutMs); } finally { const ms = Date.now() - from; if (ms > 1500 && !process.env.NODE_TEST_CONTEXT) this.log?.(`native: ${op} ${args.app ?? ""} took ${ms} ms`); }
  }
  async ask(op, args = {}, timeoutMs = this.timeoutMs) {
    if (args.app && !NO_LAUNCH.has(op)) await this.notQuit(args.app);
    if (ACTIONS.has(op)) { const held = await hands.clear(args.app); if (held > 300) this.log(`native: ${op} waited ${held} ms for their hands`); } // nothing is pressed or typed in the app they are clicking or typing in
    const name = args.app;
    if (name) args = { ...args, app: this.found.get(name) ?? (await this.names.resolve(name)) };
    try {
      const t0 = Date.now(), r = this.unseen.clean(name, await this.client.call(op, args, { timeoutMs }));
      if (TIMED) this.log(`op ${op} ${Date.now() - t0} ms, begun ${t0 % 1e6}`);
      if (name && ACTIONS.has(op)) this.lastActions.set(name, fromHelperReply(op, r));
      return r;
    } catch (e) {
      // Windows: an app named as people say it ("剪映") is found in the Start menu, then asked again.
      if (this.findApp && name && !NO_LAUNCH.has(op) && /no running app or program named/.test(e.message)) return this.startMenu(op, args, name, timeoutMs, e);
      if (!(e instanceof ConnectionLost) || !READS.has(op)) throw e;
      this.log(`native: ${op} lost its connection; retrying once`);
      return this.unseen.clean(name, await this.client.call(op, args, { timeoutMs }));
    }
  }

  // Throws when app was quit lately and is still not running, instead of letting the helper start it.
  async notQuit(app) {
    const s = this.quits.since(app);
    if (s === null) return;
    let pid = 0;
    try { ({ pid } = await this.client.call("pid", { app: await this.names.resolve(app) }, { timeoutMs: 3000 })); } catch { /* unknown: treat as not running */ }
    if (pid > 0) this.quits.forget(app);
    else throw notRunning(app, s);
  }

  // Quit app as its Quit menu command does; never launches or force-quits it. Resolves
  // {state: "quit" | "not-running" | "running", name?, waited_ms}; "running" means it is still up
  // after timeoutMs, most likely asking something first.
  async quit(app, timeoutMs = 5000) {
    if (!this.canQuit) throw new Error("quitting an app is not available on this platform yet");
    const r = await this.op("quit", { app, timeout_ms: timeoutMs }, timeoutMs + 5000);
    if (r.state !== "running") {
      this.quits.remember(app, r.name);
      this.pids.delete(String(app));
      this.dumps.delete(app);
      this.captureIds.delete(app);
    }
    return { ...r, waited_ms: timeoutMs };
  }

  // Start menu lookup for `name` (Windows); retries once if an elevated updater settles first.
  async startMenu(op, args, name, timeoutMs, err) {
    this.found.delete(name);
    const id = await this.findApp(name);
    if (!id) throw err;
    const image = /\.exe$/i.test(id) ? id.split(/[\\/]/).pop() : id;
    this.found.set(name, image);
    this.log(`native: ${name} is ${id} (Start menu)`);
    try {
      return await this.client.call(op, { ...args, app: id }, { timeoutMs: Math.max(timeoutMs, 20000) });
    } catch (e) {
      if (image === id || !/permission: elevated|started but showed no window/.test(e.message)) throw e;
      await new Promise((ok) => setTimeout(ok, this.settleMs ?? 3000));
      return this.client.call(op, { ...args, app: image }, { timeoutMs });
    }
  }

  async ax(app, full = true) {
    const r = await this.op("ax", { app, full });
    this.dumps.set(app, r.text);
    if (r.capture_id) this.captureIds.set(app, r.capture_id);
    return r.text;
  }
  // The tree once the window has come to rest: the helper looks again every 40 ms and goes on after 120 ms without a change, at the
  // latest after 1.5 s (AXSettle.swift). The mark of the last tree tells it whether the app has begun to change at all.
  async settled(app, { quietMs = 120, maxMs = 1500 } = {}) {
    const was = this.dumps.get(app);
    const r = await this.op("ax", { app, quiet_ms: quietMs, max_ms: maxMs, ...(was && { before: createHash("sha256").update(was).digest("hex").slice(0, 16) }) });
    this.dumps.set(app, r.text);
    if (r.capture_id) this.captureIds.set(app, r.capture_id);
    return r.text;
  }
  /** One command of the menu bar, by its path of titles; every command, for the layout maps. */
  async menu(app, path) { return this.op("menu", { app, path }, 5000); }
  async menus(app) { return (await this.op("menus", { app }, 20000)).items ?? []; }
  lastCaptureId(app) { return this.captureIds.get(app) ?? null; }

  // maxWidth caps the frame's width; format "jpeg" encodes in-memory in the helper (no sips fork).
  async frame(app, { maxWidth, format, quality } = {}) { return (await this.capture(app, false, maxWidth, format, quality)).png; }

  // One frame plus its on-device OCR (Apple Vision): {png, width, height, window, text: [{text, x, y,
  // width, height, confidence}]} in the frame's pixels, which coordinate input then takes.
  async screenText(app) { return this.capture(app, true); }
  /** The figures a game writes in some parts of its window ([[left, top, right, bottom], …], 0 to 1), as they stand: {text, width, height}. */
  async figures(app, areas, { live = false } = {}) { return this.op("frame", { app, figures: areas.flat(), format: "jpeg", quality: 0.1, ...(live && { live }) }); }
  /** The window as it is this moment, small, from a view that keeps running: for a game that is looked at many times a second. Not for coordinates. */
  async glance(app, maxWidth) { const r = await this.op("frame", { app, max_width: maxWidth, live: true }); return { png: Buffer.from(r.png, "base64"), width: r.width, height: r.height }; }

  async capture(app, ocr = false, maxWidth, format, quality) {
    const r = await this.op("frame", { app, ...(ocr && { ocr }), ...(maxWidth && { max_width: maxWidth }), ...(format && { format }), ...(quality != null && { quality }) });
    let png = Buffer.from(r.png, "base64");
    // A helper built before max_width returns the full frame: scale it here.
    if (maxWidth && r.width > maxWidth) {
      png = await this.scaleDown(png, maxWidth);
      r.height = Math.round((r.height * maxWidth) / r.width);
      r.width = maxWidth;
    }
    this.blanks.set(app, r.blank === true); // the window showed nothing below its title bar (docs/windows-executor.md)
    if (r.width && r.height) { this.sizes.delete(app); this.sizes.set(app, { width: r.width, height: r.height }); } // the newest picture stands last
    if (r.scale) this.scales.set(app, r.scale);
    if (r.window) this.windows.set(app, r.window);
    return { png, width: r.width, height: r.height, window: r.window, text: r.text ?? [] };
  }

  // Size of the last frame captured for app (the space of coordinates a model saw), or null.
  lastSize(app) { return this.sizes.get(app) ?? null; }
  /** One app goes by several names ("Safari", "com.apple.Safari"). A point counts in the newest picture of the app, whichever name it was taken under. */
  async samePicture(app) {
    const names = [...this.sizes.keys()].reverse();
    if (!names.length || names[0] === app) return;
    const key = await this.laneKey(app);
    for (const name of names) {
      if (name === app) return;
      if ((await this.laneKey(name)) !== key) continue;
      for (const m of [this.sizes, this.windows, this.scales]) m.has(name) ? m.set(app, m.get(name)) : m.delete(app);
      return;
    }
  }
  lastBlank(app) { return this.blanks.get(app) ?? false; }

  async hash(app) { return String((await this.op("hash", { app })).hash); }

  // Pixels refer to the last captured window so coordinate input never lands on a different window.
  measured(app, point) {
    const w = Array.isArray(point) ? this.windows.get(app) : null;
    const size = this.lastSize(app);
    return w?.id && size ? { window: w.id, size } : {};
  }

  takeLastAction(app) { const r = this.lastActions.get(app) ?? null; this.lastActions.delete(app); return r; }
  async viaCdp(op, args) {
    const ok = this.cdp ? await this.cdp.tryOp(op, args, { scale: this.scales.get(args.app) }) : null;
    if (ok && args.app) this.lastActions.set(args.app, actionResult({ effect: "unverifiable", route: "cdp" }));
    return ok;
  }

  // What an input would reach (native ActionProbe.swift), for the fixed rules: target is an element index, frame pixels,
  // {global: [x, y]} screen points, or nothing for a key.
  async probe(app, target) {
    if (target?.global) {
      const w = await this.op("window", { app }, 3000);
      return this.op("probe", { app, target: [target.global[0] - w.x, target.global[1] - w.y], window: w.windowId, size: { width: w.width, height: w.height } }, 3000);
    }
    const p = await this.op("probe", { app, ...(target !== undefined && { target }), ...this.measured(app, target) }, 3000);
    this.fronts.set(app, { front: p?.front === true, at: Date.now() });
    return p;
  }
  /** Whether the app was in front when its last input was checked, a moment ago. */
  inFront(app) { const f = this.fronts.get(app); return !!f?.front && Date.now() - f.at < 1000; }
  /** What is written in the focused text, {text} (native ActionProbe.subject): a Reply button beside it sends. */
  async subject(app) { try { return await this.op("subject", { app }, 2000); } catch { return {}; } }
  // The macOS questions open now (native SystemPopups): [{app, text, buttons}] or {app, password: true}.
  /** May Jarvis send Apple Events to this app (agent/native-tools/may-script.js)? */
  async mayControl(target, { ask = false } = {}) { return (await this.op("maycontrol", { target, ask }, ask ? 120000 : 3000)).state; }
  /** Frames of a film file: their mean colours, and one sheet of them when `columns` is given (native/ Film.swift). */
  film(path, times, { side, columns } = {}) { return this.op("film", { path, times, ...(side && { side }), ...(columns && { columns }) }, 30000); }
  async popups(app, { banners = false, strict = false, system = false } = {}) { try { return ((await this.op("popups", { ...(app && { app }), ...(banners && { banners }), ...(system && { system }) }, 2000)).popups ?? []).filter((p) => !menuBar(p)); } catch (e) { if (strict) throw e; return []; } }
  /** Remembers how the place at a point looks; likeNext says where the next one is (Follow.swift): {at, new, over}, at null when none came. */
  /** What lights up in an area, in its order, or the moment a place looks different (Watch.swift). */
  async watchStop(app) { return this.op("watch_stop", { app }, 2000); }
  async watch(app, { area, target, read, after, own, firstMs, waitMs = 15000 }) { return this.op("watch", { app, ...(read && { read }), ...(after && { after }), ...(own?.length && { own }), ...(firstMs && { first_ms: firstMs }), ...(area && { area }), ...(target && { target }), wait_ms: waitMs, ...this.measured(app, target ?? area.slice(0, 2)) }, waitMs + (read ? 15000 : 5000)); } // the first reading loads macOS's own reader
  /** game: targets that come and go; without it each place is pressed once. Gives back the middle of the thing, when the point lay beside it. */
  async like(app, target, { game = false } = {}) { return (await this.op("like", { app, target, known: true, ...(game && { game }), ...this.measured(app, target) }, 4000)).at ?? null; }
  async likeNext(app, target, waitMs = 1500) {
    const r = await this.op("like_next", { app, target, wait_ms: waitMs, known: true, ...(TIMED && { timed: true }), ...this.measured(app, target) }, waitMs + 4000);
    if (r.timing) this.log(`like_next: ${r.timing}`);
    return { at: r.at ?? null, new: r.new === true, over: r.over === true };
  }
  async page(app) { return this.op("page", { app }, 1500); } // {url, title, loaded} of the page in a browser's window, {} without one
  /** How many windows of an app stand on the screen. */
  async windowsOf(app) { const own = nameOf(app); return ((await this.op("windows", {}, 1500)).windows ?? []).filter((w) => nameOf(w.app) === own).length; }
  /** For how many seconds an app has been running, or null when it is not. */
  async age(app) { return ageOf(app); }
  /** All the words of the page in a browser's window, also those the tree leaves out; "" without a page (native PageText.swift). */
  pagePart(app, words) { return this.op("page_part", { app, words }, 6000); }
  async pageText(app) { try { return String((await this.op("page_text", { app }, 2500)).text ?? ""); } catch { return ""; } }
  /** Words written on the page that would be lost with it, or null (native PageDraft.swift). */
  async draft(app) { return (await this.op("draft", { app }, 900)).text ?? null; }
  /** Gives the browser an address in a new tab, or in the one in front: true once Return is pressed (native BrowserGo). */
  async go(app, url, { newTab = true, show = true } = {}) { try { const { went } = await this.op("go", { app, url, new_tab: newTab, show }, 4000); this.opened?.made(went?.made, url); return went?.ok === true; } catch { return false; } }
  async notificationCenter(open) { try { return (await this.op("notification_center", { open }, 4000)).yes === true; } catch { return false; } }
  /** Presses one button of a pop-up as popups() read it: {result: "closed" | "open" | "changed" | "covered" | ...} (native PopupWatcher). */
  popupPress(_app, popup, button) { return this.op("popup_press", { app: popup.app, popup: popup.id, button, ...(/terminal|iterm/i.test(popup.app) && { sheet: "terminal" }) }, 5000); }
  // The lane of an app: its running process, so a name, a bundle id and a path of one app share a
  // lane. An app that is not running, or a helper without the pid op, keys on the name.
  async laneKey(app) {
    const name = String(app);
    const hit = this.pids.get(name);
    if (hit && Date.now() - hit.at < PID_TTL_MS) return hit.key;
    let key = name.toLowerCase();
    try {
      const { pid } = await this.client.call("pid", { app: await this.names.resolve(name) }, { timeoutMs: 3000 });
      if (pid > 0) {
        key = `pid:${pid}`;
        this.pids.set(name, { key, at: Date.now() });
      }
    } catch { /* an older helper or a name it does not know */ }
    return key;
  }

  // End of a request: drop the helper's element and window bindings, of `app` only when given (other
  // apps' requests may still run). Never launches the helper.
  async reset(app) {
    if (!this.client.connected) return;
    try {
      const args = app ? { app: await this.names.resolve(app) } : {};
      await this.client.call("reset", args, { timeoutMs: 5000, launch: false });
    } catch (e) {
      this.log(`native: reset failed: ${e.message}`);
    }
  }

  async close() {
    this.cdp?.close();
    await this.reset();
    this.client.close();
    this.log("native: closed");
  }
}
