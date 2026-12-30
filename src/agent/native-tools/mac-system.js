// The Mac's ordinary settings and window moves that need no page of System Settings: each is one command, read back afterwards. Security settings and
// anything that asks for a password are not here; their page is opened instead (instant-system.js).
import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jxa, osascript } from "./sh.js";

const ok = (text, more = {}) => ({ text: `ok: ${text}`, ...more }), bad = (text) => ({ text: `error: ${text}` });
const wait = (ms) => new Promise((good) => setTimeout(good, ms));
const D = "/usr/bin/defaults", GLOBAL = ["-g"];
/** Tells the apps that are open that a setting changed. */
const tell = (run, ...names) => jxa(`ObjC.import("Foundation"); for (const n of ${JSON.stringify(names)}) $.NSDistributedNotificationCenter.defaultCenter.postNotificationNameObjectUserInfoDeliverImmediately(n, $(), $(), true)`, 3000, run).catch(() => {});
const input = (run) => run("/System/Library/PrivateFrameworks/SystemAdministration.framework/Resources/activateSettings", ["-u"]).catch(() => {}); // trackpad and keyboard: at once, not at the next login
const dockAgain = (run) => run("/usr/bin/killall", ["Dock"]).catch(() => {});

/** name: { at: where it is kept, also?: more places, on/off or values, after: what makes it count at once, say } */
const PREFS = {
  "dock side": { at: ["com.apple.dock", "orientation"], values: ["left", "bottom", "right"], after: dockAgain, say: (v) => `The Dock is ${v === "bottom" ? "at the bottom" : `on the ${v}`}.` },
  "dock magnification": { at: ["com.apple.dock", "magnification"], after: dockAgain, say: (v) => `The Dock ${v ? "magnifies its icons" : "does not magnify its icons"}.` },
  "scroll bars": { at: [...GLOBAL, "AppleShowScrollBars"], values: ["Always", "WhenScrolling", "Automatic"], after: (run) => tell(run, "AppleShowScrollBarsSettingChanged"), say: (v) => (v === "Always" ? "Scroll bars always show." : "Scroll bars show only while scrolling.") },
  "menu bar hiding": { at: [...GLOBAL, "_HIHideMenuBar"], after: (run) => tell(run, "AppleInterfaceMenuBarHidingChangedNotification"), say: (v) => (v ? "The menu bar hides by itself." : "The menu bar stays.") },
  "battery percentage": { at: ["-currentHost", "com.apple.controlcenter", "BatteryShowPercentage"], after: (run) => run("/usr/bin/killall", ["ControlCenter"]).catch(() => {}), say: (v) => (v ? "The menu bar shows the battery percentage." : "The menu bar shows the battery without the percentage.") },
  "natural scrolling": { at: [...GLOBAL, "com.apple.swipescrolldirection"], after: async (run) => { await input(run); await tell(run, "SwipeScrollDirectionDidChangeNotification"); }, say: (v) => `Natural scrolling is ${v ? "on" : "off"}.` },
  "tap to click": { at: ["com.apple.AppleMultitouchTrackpad", "Clicking"], also: [["com.apple.driver.AppleBluetoothMultitouch.trackpad", "Clicking"], ["-currentHost", ...GLOBAL, "com.apple.mouse.tapBehavior"]], after: input, say: (v) => `Tap to click is ${v ? "on" : "off"}.` },
  "file extensions": { at: [...GLOBAL, "AppleShowAllExtensions"], after: () => {}, say: (v) => `File extensions ${v ? "show" : "are hidden"} in new Finder windows.` },
  autocorrect: { at: [...GLOBAL, "NSAutomaticSpellingCorrectionEnabled"], after: () => {}, say: (v) => `Autocorrect is ${v ? "on" : "off"}, for apps opened from now on.` },
};
const ACCENTS = { graphite: -1, red: 0, orange: 1, yellow: 2, green: 3, blue: 4, purple: 5, pink: 6 };
const split = (at) => { const host = at[0] === "-currentHost" ? ["-currentHost"] : []; return [host, at.slice(host.length)]; };
const read = async (run, at) => { const [host, rest] = split(at); return run(D, [...host, "read", ...rest]).then((t) => String(t).trim(), () => ""); };
const yes = (t) => /^(?:1|true|yes)$/i.test(t);

async function pref({ name, state, to }, { run }) {
  const p = Object.hasOwn(PREFS, name) ? PREFS[name] : null;
  if (!p) return bad(`no setting ${name}`);
  const want = p.values ? p.values.find((v) => v.toLowerCase() === String(to).toLowerCase()) : state === "toggle" ? !yes(await read(run, p.at)) : state === "on";
  if (want === undefined) return bad(`${name} takes ${p.values.join(", ")}`);
  const same = p.values ? (await read(run, p.at)) === want : (await read(run, p.at)) === (want ? "1" : "0");
  if (!same) for (const at of [p.at, ...(p.also ?? [])]) { const [host, rest] = split(at); await run(D, [...host, "write", ...rest, ...(p.values ? ["-string", want] : at.at(-1) === "com.apple.mouse.tapBehavior" ? ["-int", want ? "1" : "0"] : ["-bool", String(want)])]); }
  if (!same) await p.after(run);
  const now = await read(run, p.at);
  return (p.values ? now === want : yes(now) === want) ? ok(p.say(want)) : bad("the setting did not change");
}

async function dockSize({ to = "bigger" }, { run }) {
  const was = Number(await read(run, ["com.apple.dock", "tilesize"])) || 64, now = Math.min(128, Math.max(16, was + (to === "smaller" ? -16 : 16)));
  if (now === was) return ok(`The Dock is as ${to === "smaller" ? "small" : "big"} as it gets.`);
  await run(D, ["write", "com.apple.dock", "tilesize", "-int", String(Math.round(now))]);
  await dockAgain(run);
  return ok(`The Dock is ${to}.`);
}

async function accent({ to }, { run }) {
  const colour = String(to).toLowerCase(), n = ACCENTS[colour];
  if (n === undefined) return bad(`the accent colours are ${Object.keys(ACCENTS).join(", ")}`);
  await run(D, ["write", "-g", "AppleAccentColor", "-int", String(n)]);
  await run(D, ["write", "-g", "AppleAquaColorVariant", "-int", n === -1 ? "6" : "1"]);
  await tell(run, "AppleColorPreferencesChangedNotification", "AppleAquaColorVariantChanged");
  return ok(`The accent colour is ${colour}.`);
}

let micWas = 75;
/** kind: input (the microphone) or alert. to: 0 to 100, up, down, mute, unmute. */
async function level({ kind, to }, { run }) {
  const get = async () => Number(await osascript(`${kind} volume of (get volume settings)`, 5000, run)), was = await get(), name = kind === "input" ? "microphone" : "alert volume";
  if (!Number.isFinite(was)) return bad(`this ${name} cannot be set`);
  if (kind === "input" && was > 0) micWas = was;
  const want = to === "mute" ? 0 : to === "unmute" ? was || micWas : to === "up" ? was + 10 : to === "down" ? was - 10 : Number(to), top = Math.min(100, Math.max(0, Math.round(want)));
  await osascript(`set volume ${kind} volume ${top}`, 5000, run);
  const now = await get();
  if (Math.abs(now - top) > 4) return bad(`the ${name} stayed at ${now} percent`);
  return ok(top === 0 ? `The ${kind === "input" ? "microphone is muted: its level is 0" : "alert sound is off"}.` : `The ${name} is at ${now} percent.`);
}

const ASIDE = { macbook: "macbook", "built-in": "macbook", "built in": "macbook", internal: "macbook", speakers: "speakers", speaker: "speakers", headphones: "headphones|airpods|headset|earphones|earpods|beats", headset: "headphones|airpods|headset", earphones: "headphones|airpods|earpods" };
async function soundDevice({ input: isIn = false, to }, { rt }) {
  const op = (more) => rt.engine.x.op("sounddevice", { input: isIn, ...more }, 4000), { devices, now } = await op({}), said = String(to ?? "").toLowerCase();
  if (!said) return ok(`${isIn ? "The microphone" : "The sound"} is on ${now}. There are: ${devices.join(", ")}.`);
  const re = new RegExp(ASIDE[said] ?? said.replace(/[^\p{L}\p{N} ]/gu, "."), "i"), hit = devices.find((d) => re.test(d));
  if (!hit) return bad(`there is no ${to} now. There are: ${devices.join(", ")}`);
  return ok(`${isIn ? "The microphone" : "The sound"} is on ${(await op({ to: hit })).now} now.`);
}

async function displayScale({ to }, { rt }) {
  const step = to === "bigger" ? -1 : 1, r = await rt.engine.x.op("displayscale", { step }, 6000);
  return ok(`Everything on the screen is ${to} now. Say “${step < 0 ? "smaller" : "bigger"}” to go back.`, { was: r.was });
}

const restore = async (_a, { rt }) => { const r = await rt.engine.x.op("restore", {}, 3000); return ok(`${r.app} is back.`); };

/** The window in front, as a part of the screen: [x, y, width, height]. */
const frontFrame = async (run) => JSON.parse(await jxa(`ObjC.import("AppKit"); ObjC.import("CoreGraphics");
  const pid = $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier, all = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0))), w = all.find((v) => v.kCGWindowOwnerPID === pid && v.kCGWindowLayer === 0 && v.kCGWindowBounds.Width > 100)?.kCGWindowBounds;
  JSON.stringify(w ? [w.X, w.Y, w.Width, w.Height].map(Math.round) : null)`, 3000, run));
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} at ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`; };
let film = null;
/** The Mac's own recorder, until "stop the recording". */
async function record({ part = "screen", stop }, { run }) {
  if (stop) {
    if (!film) return bad("no recording of mine is running");
    const f = film; film = null;
    f.child.kill("SIGINT");
    await Promise.race([f.over, wait(8000)]);
    return existsSync(f.file) && statSync(f.file).size > 0 ? ok(`The recording is on your desktop: ${f.file.split("/").at(-1)}.`, { file: f.file }) : bad("the recording was not saved");
  }
  if (film) return ok("It is recording already. Say “stop the recording” when you are done.");
  const file = join(homedir(), "Desktop", `Screen Recording ${stamp()}.mov`), at = part === "window" ? await frontFrame(run) : null;
  if (part === "window" && !at) return bad("no window in front to record");
  const child = spawn("/usr/sbin/screencapture", ["-v", "-x", ...(at ? [`-R${at.join(",")}`] : []), file], { stdio: "ignore" }), mine = { child, file, over: new Promise((good) => child.once("exit", good)) };
  film = mine;
  void mine.over.then(() => { if (film === mine) film = null; });
  await wait(250);
  if (film !== mine) return bad("the recording did not start");
  return ok(`Recording ${part === "window" ? "this window" : "the screen"}. Say “stop the recording” when you are done.`);
}

export const SYSTEM = { pref, dock_size: dockSize, accent, level, sound_device: soundDevice, display_scale: displayScale, restore, record };
