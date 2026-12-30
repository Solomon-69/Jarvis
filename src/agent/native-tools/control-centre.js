// Control Center: the switches, sliders and choices a person reaches from the menu bar, without System Settings. The helper opens it,
// presses, looks and closes it (native/Sources/OSDNative/ControlCentre.swift); the state said is the one macOS shows afterwards.
import { against } from "./direction.js";
import { helper } from "./mac.js";
import { runMacSettings } from "./macsettings.js";
import { exec } from "./sh.js";

const ok = (text) => ({ text: `ok: ${text}` });
/** Spoken name -> [part of the name Control Center gives it, how it is said]. */
const SWITCHES = {
  "wi-fi": ["controlcenter-wifi", "Wi-Fi"], bluetooth: ["controlcenter-bluetooth", "Bluetooth"], airdrop: ["controlcenter-airdrop", "AirDrop"],
  "dark mode": ["display.dark-mode", "Dark Mode"], "stage manager": ["windowmanager.stagemanager", "Stage Manager"],
  "do not disturb": ["controlcenter-focus-modes", "Do Not Disturb"], "screen mirroring": ["controlcenter-screen-mirroring", "Screen Mirroring"],
};
/** Behind the Display part. */
const INSIDE = { "night shift": "Night Shift", "true tone": "True Tone" };
const SLIDERS = { brightness: ["display-brightness-slider", "The screen brightness"], "keyboard light": ["keyboard-brightness-slider", "The keyboard light"], volume: ["volume-slider", "The volume"] };
const AKA = { wifi: "wi-fi", "wi fi": "wi-fi", wireless: "wi-fi", "air drop": "airdrop", dnd: "do not disturb", focus: "do not disturb", "do-not-disturb": "do not disturb", "dark-mode": "dark mode",
  "screen brightness": "brightness", "display brightness": "brightness", "keyboard brightness": "keyboard light", "keyboard backlight": "keyboard light", "backlight": "keyboard light", "airplay": "screen mirroring" };

export const partOf = (what) => { const w = String(what ?? "").toLowerCase().trim(); return AKA[w] ?? w; };
export const isSwitch = (what) => partOf(what) in SWITCHES || partOf(what) in INSIDE;

/** A switch as it is, on or off; back on by itself after `minutes`. */
async function flip(rt, key, state, run) {
  const [part, name] = SWITCHES[key], op = helper(rt);
  if (state === "look") { const r = await op("control", { part }); return ok(`${r.words.replace(/, [01]$/, "")} (${r.on ? "on" : "off"}).`); }
  const to = state === "toggle" ? !(await op("control", { part })).on : state !== "off";
  if (state === "cycle") { await op("control", { part, want: false }); await op("control", { part, want: true }); return ok(`${name} went off and is on again.`); }
  let r;
  try { r = await op("control", { part, want: to }); } catch (e) {
    // Wi-Fi shows itself on only once it has joined a network: its power says at once whether the press took.
    if (key !== "wi-fi" || !to || !/: On/.test(await run("/usr/sbin/networksetup", ["-getairportpower", "en0"]))) throw e;
    return ok("Wi-Fi is on and joining your network.");
  }
  return ok(r.was === r.on ? `${name} is ${r.on ? "on" : "off"} already.` : `${name} is ${r.on ? "on" : "off"} now.`);
}

const said = (p) => p.words.replace(/(?:, (?:On|Off))?, [01]$/i, "");

/** A switch behind the Display part, pressed only when it is not as asked. */
async function inside(rt, name, state = "toggle") {
  const op = helper(rt), part = "module-Display";
  if (state !== "look") { // at once, without opening Control Centre (ScreenColour.swift); on a macOS where that is gone, the way below
    const r = await op("screencolour", { part: name.toLowerCase(), ...(state !== "toggle" && { want: state === "on" }) }).catch(() => null);
    if (typeof r?.on === "boolean") return ok(`${name} is ${r.on ? "on" : "off"} ${r.was === r.on ? "already" : "now"}.`);
  }
  if (state === "look" || state === "toggle") {
    const it = (await op("controlparts", { part })).parts.find((p) => said(p).toLowerCase() === name.toLowerCase());
    if (!it) return { text: `error: this Mac shows no ${name}` };
    if (state === "look") return ok(`${name} is ${it.on ? "on" : "off"}.`);
    state = it.on ? "off" : "on";
  }
  const want = state === "on", r = await op("control", { part, choose: name, want });
  return r.on === want ? ok(`${name} is ${want ? "on" : "off"} ${r.was === want ? "already" : "now"}.`) : { text: `error: ${name} did not change` };
}

export async function control({ what, state, to, choose, show }, { rt, run = exec }) {
  const key = partOf(what), op = helper(rt);
  if (key in SLIDERS) {
    const [part, name] = SLIDERS[key], percent = Number.parseFloat(to);
    if (!Number.isFinite(percent)) return { text: "error: give to, 0 to 100" };
    if (key === "volume") return runMacSettings({ volume: String(Math.round(percent)) }, { run });
    const r = await op("control", { part, to: percent / 100 });
    const no = against(name.replace(/^The /, ""), percent, r.was * 100);
    if (no) { await op("control", { part, to: r.was }); return { text: no }; }
    return Math.abs(r.now * 100 - percent) < 4 ? ok(`${name} is ${Math.round(r.now * 100)} percent, from ${Math.round(r.was * 100)}.`) : { text: `error: ${name} is ${Math.round(r.now * 100)} percent` };
  }
  if (key in INSIDE) return inside(rt, INSIDE[key], state);
  if (!(key in SWITCHES)) return { text: `error: Control Center has: ${[...Object.keys(SWITCHES), ...Object.keys(INSIDE), ...Object.keys(SLIDERS)].join(", ")}` };
  const [part, name] = SWITCHES[key];
  if (choose) { const r = await op("control", { part, choose: String(choose), ...(key === "airdrop" && { want: true }) }); return ok(`${name}: ${said({ words: r.chose })} is ${r.on ? "on" : "off"} ${r.was === r.on ? "already" : "now"}.`); }
  if (show) { const { parts } = await op("controlparts", { part }); return ok(`${name} shows: ${parts.map((p) => `${said(p)}${p.on ? " (on)" : ""}`).filter((w) => w.trim()).join("; ")}`); }
  return flip(rt, key, state ?? "toggle", run);
}
