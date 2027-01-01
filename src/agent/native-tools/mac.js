// mac: things macOS does by itself with one command, so no window is read and no model is asked: what runs, battery, space, address,
// windows side by side, desktops, screenshots, the clipboard, keep awake, lock. Each action reads back what it did before it says "ok".
import { levelChanged } from "../levels.js";
import { SYSTEM } from "./mac-system.js";
import { clearStageOf } from "../clear-stage.js";
import { tidyOf } from "../tidy.js";
import { closeAll, hideAll } from "./close-all.js";
import { control } from "./control-centre.js";
import { desktop, dockMenu, emoji, focus, views } from "./mac-desktops.js";
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { homedir, networkInterfaces } from "node:os";
import { join } from "node:path";
import { platform } from "../../platform/index.js";
import { frontApp } from "../../executor/pen.js";
import { placeTime } from "./places.js";
import { exec, jxa, osascript, resolveHomePath } from "./sh.js";
import { against } from "./direction.js";
import { runTwoWindows } from "./two-windows.js";
import { saidWords } from "../../rules/index.js";
import { openBehind } from "../../hands.js";

const OWN = "com.solomon.macpilot";
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ok = (text, more = {}) => ({ text: `ok: ${text}`, ...more });
const RUNNING = `ObjC.import("AppKit"); const all = ObjC.unwrap($.NSWorkspace.sharedWorkspace.runningApplications).filter((a) => a.activationPolicy == 0);
  const name = (a) => ObjC.unwrap(a.localizedName), id = (a) => ObjC.unwrap(a.bundleIdentifier) || "";`;
// By its shown name, its id or its file's name, spaces or not: "GeForceNOW" (the file) runs as "NVIDIA GeForce NOW" and "was not running" (30 Dec 2026).
const named = (app) => `all.filter((a) => [name(a), id(a), (ObjC.unwrap(a.bundleURL.lastPathComponent) || "").replace(/\\.app$/i, "")].some((n) => String(n).toLowerCase().replace(/\\s+/g, "") === ${JSON.stringify(String(app).toLowerCase().replace(/\s+/g, ""))}))`;
const events = (script, run) => osascript(`tell application "System Events"\n${script}\nend tell`, 8000, run);
/** A key macOS itself listens for (next desktop, lock): it goes to the system, not to an app. */
const systemKey = (code, mods, rt) => helper(rt)("systemkey", { code, mods });
/** Jarvis's own helper: it has its rights already, so macOS asks nothing (native/Sources/OSDNative/Desk.swift). */
export const helper = (rt) => {
  const x = rt?.executor;
  if (typeof x?.op !== "function") throw new Error("Jarvis's helper is not running");
  return (op, args) => x.op(op, args, 5000);
};

async function hide({ app, others }, { run }) {
  const n = await jxa(`${RUNNING} const front = ObjC.unwrap($.NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier);
    const hits = ${others ? `all.filter((a) => id(a) !== front && id(a) !== "${OWN}" && !a.hidden)` : named(app)}; hits.forEach((a) => a.hide); hits.length`, 5000, run);
  if (!others && !Number(n)) return ok(`${app} is not open.`); // nothing to hide, and nobody has to think about it
  return ok(others ? "Everything else is hidden." : `${app} is hidden.`);
}

async function forceQuit({ app }, { run }) {
  if (/^(?:finder|jarvis|loginwindow)$/i.test(app)) return { text: `error: ${app} is not force quit` };
  const n = await jxa(`${RUNNING} const hits = ${named(app)}; hits.forEach((a) => a.forceTerminate); hits.length`, 5000, run);
  if (!Number(n)) return { text: `ok: ${app} was not running.` };
  for (let i = 0; i < 20; i++) {
    if (!Number(await jxa(`${RUNNING} ${named(app)}.length`, 5000, run))) return ok(`${app} is gone.`);
    await wait(100);
  }
  return { text: `error: ${app} is still running` };
}

const running = async (_a, { run }) => ok(`Open now: ${await jxa(`${RUNNING} all.filter((a) => id(a) !== "${OWN}").map(name).join(", ")`, 5000, run)}.`);

async function battery(_a, { run }) {
  const s = await run("/usr/bin/pmset", ["-g", "batt"]), p = /(\d+)%;\s*([\w ]+)/.exec(s);
  return p ? ok(`${p[1]} percent, ${/^(?:charging|charged|finishing)/.test(p[2]) ? "charging" : /AC Power/.test(s) ? "plugged in" : "on battery"}.`) : { text: "error: this Mac has no battery" };
}

async function storage(_a, { run }) {
  const [free, all] = JSON.parse(await jxa(`ObjC.import("Foundation"); const u = $.NSURL.fileURLWithPath("/"), get = (k) => { const v = Ref(); u.getResourceValueForKeyError(v, k, null); return Number(ObjC.unwrap(v[0])); };
    JSON.stringify([get("NSURLVolumeAvailableCapacityForImportantUsageKey"), get("NSURLVolumeTotalCapacityKey")])`, 5000, run));
  const gb = (n) => (n / 1e9).toFixed(n < 1e11 ? 1 : 0);
  return ok(`${gb(free)} GB free of ${gb(all)} GB, so the disk is ${Math.round((1 - free / all) * 100)} percent full.`);
}

function address() {
  const list = Object.entries(networkInterfaces()).flatMap(([name, a]) => a.filter((i) => i.family === "IPv4" && !i.internal).map((i) => ({ name, ip: i.address })));
  const main = list.find((i) => i.name === "en0") ?? list.find((i) => /^en/.test(i.name)) ?? list[0];
  return main ? ok(`Your address on this network is ${main.ip}.`) : { text: "error: this Mac is not on a network" };
}

async function about(_a, { run }) {
  const [hw, v] = await Promise.all([run("/usr/sbin/system_profiler", ["SPHardwareDataType", "-json"], { timeout: 10_000 }), run("/usr/bin/sw_vers", ["-productVersion"])]);
  const h = JSON.parse(hw).SPHardwareDataType[0];
  return ok(`${h.machine_name}, ${h.chip_type ?? h.cpu_type}, ${h.physical_memory}, macOS ${v}.`);
}

async function busiest(_a, { run }) {
  const rows = (await run("/bin/ps", ["-Aceo", "pcpu=,comm=", "-r"])).split("\n").slice(0, 4).map((l) => /^\s*([\d.,]+)\s+(.+)$/.exec(l)).filter(Boolean);
  return ok(`${rows[0][2]} uses the most, ${rows[0][1]} percent of one core. Then ${rows.slice(1).map((r) => `${r[2]} (${r[1]})`).join(", ")}.`);
}

/** Windows side by side, filling the screen or in the middle: the frame is set, then read back. */
async function arrange({ left, middle, right, app, place }, { rt }) {
  const front = left && right ? null : (await frontApp().catch(() => null))?.name;
  const want = [...(left ? [[left, "left"]] : []), ...(right ? [[right, "right"]] : []), ...(place ? [[app ?? front, place]] : [])];
  if (!want.length || want.some(([a]) => !a)) return { text: "error: no window to place" };
  const tidy = tidyOf(rt); // one part of Jarvis places windows, once
  if (left && right && tidy.pair) {
    const r = await tidy.pair(...[left, middle, right].filter(Boolean)), bad = Object.entries(r.left)[0];
    const named = bad && !middle ? await runTwoWindows({ left: { name: left }, right: { name: right } }, { rt }) : null; // two windows of one app, by their names
    if (named?.text.startsWith("ok")) return { text: named.text };
    if (bad) return { text: `error: ${bad[0]} could not be placed: ${/none|closed/.test(bad[1]) ? "it has no window" : bad[1]}` };
    const away = await clearStageOf(rt).only([left, middle, right].filter(Boolean)).catch(() => []); // "only those two"
    return ok(`${left} is on the left${middle ? `, ${middle} in the middle` : ""} and ${right} on the right${r.overlap ? "; they overlap a little, because they do not get narrower" : ""}.${away.length ? ` Out of sight, nothing lost: ${away.join(", ")}.` : ""}`);
  }
  for (const [name, where] of want) await helper(rt)("place", { app: name, place: where });
  return ok(left && right ? `${left} is on the left and ${right} on the right.` : place === "centre" ? "The window is in the middle." : place === "fill" ? "The window fills the screen." : place === "other" ? "The window is on the other screen." : /^(?:top|bottom)/.test(place ?? "") ? `The window is ${place.length > 6 ? "in" : "on"} the ${place.replace(/^(top|bottom)(?=.)/, "$1 ")}${place.length > 6 ? " corner" : ""}.` : `The window is on the ${place ?? (left ? "left" : "right")}.`);
}

/** Every window on the screen, front first, with its place: what a second look at "side by side" needs. */
async function replace({ find, with: by = "" }, { rt }) {
  const app = (await frontApp())?.bundle, { count } = await helper(rt)("replace", { app, find, with: by });
  return ok(`Replaced in ${count} place${count === 1 ? "" : "s"}.`);
}

const HIDDEN_MS = 150;
const IS_OFF = /\b(?:off|inactive|disabled|paused|stopped)\b/i;
/** Turns a menu bar app on or off by its icon, which says which it is. An icon that says neither: the app being there is "on". */
async function menuSwitch(app, want, rt) {
  let there = null; // since when the app runs without an icon to be seen
  const icon = (press) => helper(rt)("menuicon", { app, press }).then((r) => r.icon ?? "", (e) => { if (/no icon in the menu bar/.test(e.message)) there ??= Date.now(); return null; }), off = want === "off";
  const until = async (test, ms) => { for (const end = Date.now() + ms; ; ) { const s = await icon(false); if (s !== null && test(s)) return s; if (Date.now() > end || (there && Date.now() - there > HIDDEN_MS)) return null; await new Promise((k) => setTimeout(k, 80)); } };
  const says = await until(() => true, 8000);
  // A full menu bar: macOS keeps the icons that do not fit behind its « and gives them to nobody. The app itself runs.
  if (says === null && there && !off) return ok(`${app} is on; the menu bar is full, so macOS keeps its icon behind the «.`);
  if (says === null) throw new Error(`${app} has no icon in the menu bar that can be seen`);
  if (/\b(?:dark|light) mode\b/i.test(says)) throw new Error(`the icon of ${app} changes how the whole Mac looks`);
  const tells = IS_OFF.test(says) || /\b(?:on|active|awake|enabled|running)\b/i.test(says.replaceAll(app, ""));
  if (!tells) { if (off) throw new Error(`the icon of ${app} does not say whether it is on`); return ok(`${app} is running in the menu bar.`); }
  if (IS_OFF.test(says) === off) return ok(`${app} is ${want} in the menu bar.`);
  await icon(true);
  if ((await until((s) => IS_OFF.test(s) === off, 1500)) === null) throw new Error(`${app} did not turn ${want}`);
  return ok(`${app} is ${want} in the menu bar.`);
}

async function menuIcon({ app, want, choose, keep }, { rt }) {
  if (!choose && (want === "on" || want === "off")) return menuSwitch(app, want, rt);
  if (!app) { const { icons } = await helper(rt)("menubar", {}); return ok(`in the menu bar: ${icons.map((i) => i.app || i.words).filter(Boolean).join(", ")}`); }
  const r = await helper(rt)("menubar", { name: app, ...(choose && { choose: String(choose), ...(want && { want: want === "on" }) }), ...(keep && { keep: true }) });
  if (r.already) return ok(`${r.chose} is${r.now || " off"} already in ${r.app}'s menu.`);
  if (r.chose) return ok(`${r.chose} is pressed in ${r.app}'s menu${r.now && r.now !== r.was ? `; it is${r.now} now` : ""}.`);
  return ok(`${r.app}'s menu${keep ? " is open and" : ""} shows: ${r.items.slice(0, 60).map((i) => i.slice(0, 90)).join(" | ")}`);
}

async function windows(_a, { rt }) {
  const [list, [w, h]] = await Promise.all([helper(rt)("windows", {}), jxa(`ObjC.import("AppKit"); const f = $.NSScreen.mainScreen.frame.size; JSON.stringify([f.width, f.height])`, 5000).then(JSON.parse)]);
  return ok(`the screen is ${w} x ${h}. Front first: ${list.windows.map((x) => { const [l, t, a, b] = String(x.frame).split(","); return `${x.app} "${x.title}" from (${l}, ${t}), ${a} x ${b}`; }).join("; ")}`);
}

/** The apps with a window, said as a person would. */
async function openNow(_a, { rt }) {
  const { windows: all } = await helper(rt)("windows", {}), apps = [...new Set(all.map((w) => w.app).filter((a) => a && a !== "Jarvis"))];
  if (!apps.length) return ok("No windows are open.");
  const [first, ...rest] = apps, title = all.find((w) => w.app === first)?.title;
  return ok(`${first} is in front${title && title !== first ? ` (${title})` : ""}.${rest.length ? ` Also open: ${rest.join(", ")}.` : ""}`);
}

async function nextWindow({ app }, { rt }) {
  const name = app ?? (await frontApp())?.name;
  return ok(`${(await helper(rt)("nextwindow", { app: name })).title || "The next window"} is in front.`);
}


async function bright({ to = "up" }, { rt }) {
  const percent = Number.parseFloat(to);
  if (Number.isFinite(percent)) {
    const want = Math.min(100, Math.max(0, percent)) / 100, { now: is } = await helper(rt)("brightness", { step: 0 });
    const no = against("screen brightness", percent, is * 100);
    if (no) return { text: no };
    const { now } = await helper(rt)("brightness", { step: want - is });
    levelChanged("brightness", is * 100, now * 100);
    if (Math.abs(now - want) > 0.03) return { text: `error: the brightness is ${Math.round(now * 100)} percent, not ${Math.round(want * 100)}` };
    return ok(`The screen brightness is ${Math.round(now * 100)} percent, from ${Math.round(is * 100)}.`);
  }
  const { was, now } = await helper(rt)("brightness", { step: to === "down" ? -0.125 : 0.125 });
  levelChanged("brightness", was * 100, now * 100);
  if (Math.abs(now - was) < 0.01) return ok(to === "down" ? "The screen is as dark as it goes." : "The screen is as bright as it goes already.");
  return ok(`The screen is ${to === "down" ? "darker" : "brighter"}: ${Math.round(now * 100)} percent, from ${Math.round(was * 100)}.`);
}
// The play key starts what is stopped and stops what plays, so first: is there sound now?
const sounding = async (run) => /coreaudiod[^\n]*audio[^\n]*(?:preventuseridlesleep|audio-out)/i.test(await run("/usr/bin/pmset", ["-g", "assertions"]).catch(() => ""));
const music = async ({ key = "play" }, { run, rt }) => {
  if (key === "pause" && !(await sounding(run))) return ok("Nothing is playing.");
  if (key === "play" && (await sounding(run))) return ok("It is playing.");
  if (key === "pause") key = "play"; await helper(rt)("mediakey", { key }); return ok({ play: "Done.", next: "Next one.", previous: "The one before." }[key]); };

/** What stays changed on the Mac is changed only for somebody who names it: the Dock once hid itself after a task nobody remembers. */
const setting = (read, write, on, off, names) => async ({ state }, { run, rt }) => {
  const words = saidWords();
  if (names && words.length && !words.some((w) => names.test(w))) return { text: "error: this changes how the user's Mac behaves, and they did not ask for that. Leave it as it is" };
  const was = (await read(run)) === true, want = state === "toggle" || !state ? !was : state === "on";
  if (was !== want) await write(run, want, rt);
  for (let i = 0; i < 10 && (await read(run)) !== want; i++) await wait(80);
  return (await read(run)) === want ? ok(want ? on : off) : { text: "error: the setting did not change" };
};
const pref = (domain, key) => async (run) => /^(?:1|true|yes)$/i.test(await run("/usr/bin/defaults", ["read", domain, key]).catch(() => "0"));
const dockHides = pref("com.apple.dock", "autohide");
const dock = setting(dockHides, (_run, _v, rt) => systemKey(2, ["cmd", "alt"], rt), "The Dock hides by itself.", "The Dock stays on the screen.", /\bdock\b|\b(?:show|hide|keep) the docs?\b/i); // its own shortcut
const stageManager = setting(pref("com.apple.WindowManager", "GloballyEnabled"), (run, v) => run("/usr/bin/defaults", ["write", "com.apple.WindowManager", "GloballyEnabled", "-bool", String(v)]), "Stage Manager is on.", "Stage Manager is off.");
const hiddenFiles = setting(pref("com.apple.finder", "AppleShowAllFiles"), async (run, v, rt) => {
  if ((await frontApp().catch(() => null))?.bundle === "com.apple.finder") await systemKey(47, ["cmd", "shift"], rt);
  else await run("/usr/bin/defaults", ["write", "com.apple.finder", "AppleShowAllFiles", "-bool", String(v)]);
}, "Hidden files show.", "Hidden files are hidden.");

/** What has a key of its own on every Mac, or a place in Finder. */
const KEYS = { spotlight: [49, ["cmd"], "Spotlight is open."], "control centre": [8, ["fn"], "Control Centre is open."], notifications: [45, ["fn"], "Notification Centre is open."], select: [21, ["cmd", "shift"], "Drag over the part you want. The picture goes to your desktop."] };
const OPENS_MS = 2500;
async function pressKey({ what, off = false }, { run, rt }) {
  if (what === "trash") { await run("/usr/bin/open", openBehind([join(homedir(), ".Trash")])); return ok("The Trash is open."); }
  const k = KEYS[what];
  if (!k) return { text: `error: key does ${Object.keys(KEYS).join(", ")}, trash` };
  // The same key opens and closes it: open already, it is left alone, and it is called open once it is seen.
  const shows = async () => (await helper(rt)("shows", { what })).shows;
  const done = off ? `${k[2].replace(/ is open\.$/, "")} is closed.` : k[2];
  if (what !== "select" && await shows() !== off) return ok(done);
  await systemKey(k[0], k[1], rt);
  for (let left = OPENS_MS; left > 0; left -= 40) { if (what === "select" || await shows() !== off) return ok(done); await new Promise((done) => setTimeout(done, 40)); }
  return { text: `error: ${what} did not ${off ? "close" : "open"}` };
}

let awake = null;
async function keepAwake({ minutes = 60, off }, { run }) {
  if (awake) { awake.kill(); awake = null; }
  if (off) return ok("The Mac may sleep again.");
  const mine = spawn("/usr/bin/caffeinate", ["-d", "-i", "-t", String(Math.round(minutes * 60))], { stdio: "ignore", detached: true });
  mine.on("exit", () => { if (awake === mine) awake = null; });
  mine.unref();
  awake = mine;
  await wait(120);
  const held = (await run("/usr/bin/pmset", ["-g", "assertions"]).catch(() => "")).includes(`pid ${mine.pid}(caffeinate)`);
  return mine.pid && held ? ok(`The Mac stays awake for ${minutes} minute${minutes === 1 ? "" : "s"}; macOS lists it as kept awake now.`) : { text: "error: the Mac could not be kept awake" };
}

const readSetting = {
  trackpad: async (run) => { const v = await run("/usr/bin/defaults", ["read", "-g", "com.apple.trackpad.scaling"]).catch(() => null); return v ? `Your trackpad speed is ${Math.round(Number(v) * 3)}, on the slider from 0 to 9 in System Settings.` : "Your trackpad has the standard speed, 3 on the slider from 0 to 9 in System Settings."; },
  browser: async (run) => `Your default browser is ${await jxa(`ObjC.import("AppKit"); ObjC.unwrap($.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("https://apple.com")).lastPathComponent).replace(/\\.app$/, "")`, 5000, run)}.`,
  login: async (run) => { const l = await events("return name of every login item", run); return l ? `These open at login: ${l}.` : "Nothing opens at login."; },
};
const setup = async ({ what }, { run }) => (readSetting[what] ? ok(await readSetting[what](run)) : { text: `error: no setting ${what}` });

/** A place for a new file that never takes the name of one that is there. */
export function freshPath(dir, stem, ext) {
  mkdirSync(dir, { recursive: true });
  for (let i = 1; ; i++) { const p = join(dir, `${stem}${i > 1 ? ` ${i}` : ""}${ext}`); if (!existsSync(p)) return p; }
}
const stamp = (d = new Date()) => { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} at ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`; };

/** The window in front, from the list macOS keeps at this moment: an id remembered from a moment ago may belong to a window that has gone. */
const frontWindow = async (run) => Number(await jxa(`ObjC.import("AppKit"); ObjC.import("CoreGraphics");
  const pid = $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier, all = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0)));
  String(all.find((w) => w.kCGWindowOwnerPID === pid && w.kCGWindowLayer === 0 && w.kCGWindowBounds.Width > 100 && w.kCGWindowBounds.Height > 60)?.kCGWindowNumber ?? 0)`, 5000, run));

async function screenshot({ part = "screen", to, seconds }, { run }) {
  const dir = to ? resolveHomePath(to, { searchDesktop: true }) : join(homedir(), "Desktop");
  const movie = part === "movie", file = part === "clipboard" ? null : freshPath(dir, `${movie ? "Screen Recording" : "Screenshot"} ${stamp()}`, movie ? ".mov" : ".png");
  const args = ["-x"];
  if (movie) args.push("-v", `-V${Math.min(600, Math.max(1, Math.round(seconds || 5)))}`);
  if (part === "clipboard") args.push("-c");
  if (part === "window") {
    const id = await frontWindow(run);
    if (!id) return { text: "error: no window in front to take a picture of" };
    args.push("-o", `-l${id}`);
  }
  if (/^(?:top|bottom|left|right)$/.test(part)) {
    const [w, h] = JSON.parse(await jxa(`ObjC.import("AppKit"); const f = $.NSScreen.mainScreen.frame.size; JSON.stringify([f.width, f.height])`, 5000, run)), hw = Math.round(w / 2), hh = Math.round(h / 2);
    args.push(`-R${{ top: [0, 0, w, hh], bottom: [0, hh, w, h - hh], left: [0, 0, hw, h], right: [hw, 0, w - hw, h] }[part].join(",")}`);
  }
  await run("/usr/sbin/screencapture", file ? [...args, file] : args, { timeout: ((seconds || 5) + 20) * 1000 });
  if (!file) return ok("The screenshot is on the clipboard.");
  if (!existsSync(file) || !statSync(file).size) return { text: "error: no picture was saved" };
  return ok(`Saved ${file.replace(homedir(), "~")}.`, { file });
}

const pasted = (run) => run("/usr/bin/pbpaste", []);
const clipboard = async (_a, { run }) => { const t = await pasted(run); return ok(t ? `The clipboard has: ${t.slice(0, 600)}` : "The clipboard has no text."); };
export const toClipboard = (text) => new Promise((good, bad) => { const p = execFile("/usr/bin/pbcopy", [], { env: { ...process.env, LANG: "en_US.UTF-8" } }, (e) => (e ? bad(e) : good())); p.stdin.end(text); });

async function wifi({ state }, { run }) {
  const port = /Hardware Port: Wi-Fi\s+Device: (\w+)/.exec(await run("/usr/sbin/networksetup", ["-listallhardwareports"]))?.[1];
  if (!port) return { text: "error: this Mac has no Wi-Fi" };
  const power = (v) => run("/usr/sbin/networksetup", ["-setairportpower", port, v]);
  if (state === "cycle") { await power("off"); await wait(1200); }
  await power(state === "off" ? "off" : "on");
  if (state === "off") return ok("Wi-Fi is off.");
  for (let i = 0; i < 60; i++) { if (networkInterfaces()[port]?.some((a) => a.family === "IPv4")) return ok(state === "cycle" ? "Wi-Fi went off and is back on." : "Wi-Fi is on."); await wait(250); }
  return { text: "error: Wi-Fi is on, but not connected after 15 seconds" };
}

const sleepNow = async ({ what }, { run, rt }) => {
  if (what === "saver") { await run("/usr/bin/open", ["-a", "ScreenSaverEngine"]); return ok("The screen saver runs."); }
  if (what === "lock") { await systemKey(12, ["ctrl", "cmd"], rt); return ok("The Mac is locked."); }
  await run("/usr/bin/pmset", [what === "display" ? "displaysleepnow" : "sleepnow"]);
  return ok(what === "display" ? "The screen is off." : "The Mac goes to sleep.");
};
const time = ({ place }) => { const t = placeTime(place); return t ? ok(t) : { text: `error: the time zone of ${place} is not known here` }; };
const lookup = async ({ word }, { run }) => { await run("/usr/bin/open", openBehind([`dict://${encodeURIComponent(word)}`])); return ok(`Dictionary shows ${word}.`); };
const WAY = { walking: "w", driving: "d", transit: "r" };
const route = async ({ from, to, by }, { run }) => {
  const q = new URLSearchParams({ saddr: from, daddr: to, ...(WAY[by] && { dirflg: WAY[by] }) });
  await run("/usr/bin/open", openBehind([`maps://?${q}`]));
  return ok(`Maps shows the way from ${from} to ${to}.`);
};
const font = async ({ name }, { run }) => {
  const all = JSON.parse(await jxa(`ObjC.import("AppKit"); JSON.stringify(ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies))`, 8000, run)), hit = all.find((f) => f.toLowerCase() === name.toLowerCase());
  return ok(hit ? `Yes, you have ${hit}.` : `No, there is no font called ${name}.`);
};

const DO = { open_now: openNow, close_all: closeAll, leave: async (_a, { rt }) => { rt?.leave?.(); return ok("Goodbye."); }, hide_all: hideAll, control, hide, force_quit: forceQuit, running, battery, storage, address, about, busiest, arrange, replace, menu_icon: menuIcon, windows, next_window: nextWindow, views, desktop, dock_menu: dockMenu, focus, dock, brightness: bright, music, stage_manager: stageManager, hidden_files: hiddenFiles,
  ...SYSTEM, key: pressKey, keep_awake: keepAwake, setup, screenshot, clipboard, wifi, sleep: sleepNow, time, emoji, lookup, route, font };
export const MAC_DOES = Object.keys(DO);
export const MAC_HELP = `args: {do, ...}. running, battery, storage, address, about, busiest, clipboard, windows (their places on the screen): no more args, they answer. close_all or hide_all {keep?: [apps to leave], front?: true (leave the one in front too)}: every app at once, unsaved work is saved; hide {app} or {others: true}; force_quit {app};
arrange {left: app, middle?: app, right: app}, for two windows of one app {left: a window's name, right: a window's name}, or {place: left|right|fill|centre, app?}; menu_icon {app?, choose?: a line or "Theme > Dark", keep?: true, want?: on|off}: the icons at the right of the menu bar: none given lists them, app reads its menu, choose presses a line there, keep leaves it open to see, want turns it on or off; next_window {app?}; desktop {to: next|previous|new|remove}; dock_menu {app}: open its menu in the Dock; focus {state: on|off|cycle}: Do Not Disturb; replace {find, with} (in the text the cursor is in); views {view: all|desktop|app}; desktop {to: next|previous};
dock, stage_manager, hidden_files {state: on|off} (dock on = it hides); control {what: wi-fi|bluetooth|airdrop|dark mode|stage manager|do not disturb|night shift|true tone|screen mirroring, state: on|off|toggle|look, show: true (its networks, devices, choices), choose: one of those (Contacts Only, a network)} or {what: brightness|keyboard light, to: 0-100}: Control Center, always instead of System Settings; brightness {to: up|down|0-100}; music {key: play|pause|next|previous}; keep_awake {minutes} or {off: true}; setup {what: trackpad|browser|login};
screenshot {part: screen|window|top|bottom|left|right|clipboard|movie, seconds?, to?: folder}; sleep {what: saver|display|lock|mac}; time {place}; lookup {word}; route {from, to, by?}; font {name}; emoji.`;

export async function runMac(args = {}, { run = exec, rt, os = platform.name } = {}) {
  if (os !== "darwin") return { text: "error: mac is for macOS" };
  const f = Object.hasOwn(DO, args.do) ? DO[args.do] : null;
  if (!f) return { text: `error: mac does ${MAC_DOES.join(", ")}` };
  try { return await f(args, { run, rt }); } catch (e) { return { text: `error: ${e.message}` }; }
}
