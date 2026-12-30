// mac_settings: open a page of System Settings by name, or set the sound volume, without clicking through menus. The
// switches on a page are then pressed like any other app's (click on System Settings).
import { platform } from "../../platform/index.js";
import { exec, osascript } from "./sh.js";
import { saidWords } from "../../rules/index.js";
import { against } from "./direction.js";

const ext = (id) => `com.apple.${id}-Settings.extension`;
const SECURITY = "com.apple.settings.PrivacySecurity.extension";
// Page names as people say them -> what System Settings calls the page.
export const PANES = {
  "wi-fi": "com.apple.wifi-settings-extension", wifi: "com.apple.wifi-settings-extension", bluetooth: "com.apple.BluetoothSettings",
  network: ext("Network"), vpn: ext("Network"), battery: ext("Battery"), general: "com.apple.systempreferences.GeneralSettings",
  accessibility: ext("Accessibility"), appearance: ext("Appearance"), wallpaper: ext("Wallpaper"), "control center": ext("ControlCenter"),
  "control centre": ext("ControlCenter"), "desktop and dock": ext("Desktop"), dock: ext("Desktop"), displays: ext("Displays"), display: ext("Displays"),
  notifications: ext("Notifications"), sound: ext("Sound"), focus: ext("Focus"), "screen time": ext("Screen-Time"),
  "lock screen": ext("Lock-Screen"), keyboard: ext("Keyboard"), mouse: ext("Mouse"), trackpad: ext("Trackpad"),
  printers: ext("Print-Scan"), "printers and scanners": ext("Print-Scan"), "date and time": ext("Date-Time"), "login items": ext("LoginItems"),
  "software update": ext("Software-Update"), storage: "com.apple.settings.Storage", sharing: ext("Sharing"), "time machine": ext("Time-Machine"),
  privacy: SECURITY, security: SECURITY, "privacy and security": SECURITY,
  camera: `${SECURITY}?Privacy_Camera`, microphone: `${SECURITY}?Privacy_Microphone`, "screen recording": `${SECURITY}?Privacy_ScreenCapture`,
  "accessibility access": `${SECURITY}?Privacy_Accessibility`, "full disk access": `${SECURITY}?Privacy_AllFiles`,
  "files and folders": `${SECURITY}?Privacy_FilesAndFolders`, automation: `${SECURITY}?Privacy_Automation`, "location services": `${SECURITY}?Privacy_LocationServices`,
};

export const paneId = (name) => {
  const key = String(name ?? "").toLowerCase().replace(/&/g, "and").replace(/\b(the|settings?|preferences|page|pane|panel|tab)\b/g, " ").replace(/\s+/g, " ").trim();
  return PANES[key] ?? null;
};

const RE = /\b(settings?|preferences|volume|sound|louder|quieter|mute|unmute|wi-?fi|bluetooth|battery|display|wallpaper|dock|notifications?|privacy|security|permissions?|gatekeeper|anyway|trackpad|keyboard|network|focus|screen (?:saver|time|recording)|software update)\b/i;
export const wantsMacSettings = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && RE.test(m.content));

export const MAC_SETTINGS_HELP = "Open one page of macOS System Settings in the background (page), or change the sound volume (volume). After page, observe and click the app \"System Settings\" to change a switch or menu there.";
export const MAC_SETTINGS_PROPERTIES = {
  page: { type: "string", description: `Page to open, one of: ${Object.keys(PANES).filter((k) => !["wifi", "display", "control centre", "dock", "printers", "security", "privacy"].includes(k)).join(", ")}` },
  volume: { type: "string", description: "0 to 100, up, down, mute or unmute" },
};

// macOS sometimes plays an earlier "mute" back up to 0.8 s after a new "unmute" (30 Dec 2026: 4 of 12 tries, without Jarvis too), so the answer
// said the sound was on while the Mac stayed silent. The answer goes out at once; this looks on for two seconds and sets it again if it flipped.
// A mute needs no watch (it held 6 of 6 times), and one still under way would silence a Mac that was just turned on again.
let holding = 0;
async function holdSound(run) {
  const mine = ++holding;
  for (let i = 0; i < 7; i++) {
    await new Promise((r) => setTimeout(r, 300));
    if (mine !== holding) return;
    // a process of its own: the resident one can still see the state it set itself
    await run("/usr/bin/osascript", ["-e", "if output muted of (get volume settings) is true then set volume without output muted"], { timeout: 4000 }).catch(() => {});
  }
}

async function setVolume(v, run, said) {
  const s = String(v).trim().toLowerCase().replace(/%$/, "");
  const now = "set s to get volume settings\nreturn (output volume of s as text) & \",\" & (output muted of s as text)";
  let set;
  if (/^\d{1,3}$/.test(s) && said.length) {
    const is = Number.parseInt(await osascript("output volume of (get volume settings)", 8000, run).catch(() => ""), 10), no = against("volume", Number(s), is, said);
    if (no) return { text: no };
  }
  if (/^\d{1,3}$/.test(s) && Number(s) <= 100) set = `set volume output volume ${Number(s)}${Number(s) > 0 ? "\nset volume without output muted" : ""}`;
  else if (s === "up" || s === "down") set = `set v to (output volume of (get volume settings)) ${s === "up" ? "+" : "-"} 12\nif v > 100 then set v to 100\nif v < 0 then set v to 0\nset volume output volume v`;
  else if (s === "read") set = "";
  else if (s === "mute") set = "set volume with output muted";
  else if (s === "unmute") set = "set volume without output muted";
  else return { text: "error: volume must be 0 to 100, up, down, mute or unmute" };
  const [level, muted] = (await osascript(`${set}\n${now}`, 8000, run)).trim().split(",");
  if (!/^\d+$/.test(level)) return { text: "error: this sound output has no volume the Mac can set (an external display or audio interface sets its own)" };
  if (s !== "read") {
    holding++; // a newer wish ends an older watch
    if (s === "unmute" || /^[1-9]/.test(s)) holdSound(run);
  }
  return { text: `ok: the volume is ${level}%${muted === "true" ? ", muted" : ""}` };
}

export async function runMacSettings(args = {}, { run = exec, said = saidWords() } = {}) {
  if (platform.name !== "darwin") return { text: "error: mac_settings is for macOS" };
  if (args.volume !== undefined && args.volume !== "") return setVolume(args.volume, run, said);
  const id = paneId(args.page);
  if (!id) return { text: `error: no page called "${args.page ?? ""}"; open the app "System Settings" and click it in the sidebar` };
  await run("/usr/bin/open", ["-g", `x-apple.systempreferences:${id}`], { timeout: 8000 });
  return { app: "System Settings", text: `ok: System Settings shows ${args.page} (in the background)` };
}
