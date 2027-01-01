// mac_settings: open a page of System Settings by name, or set the sound volume, without clicking through menus. The
// switches on a page are then pressed like any other app's (click on System Settings).
import { levelChanged } from "../levels.js";
import { platform } from "../../platform/index.js";
import { exec, osascript } from "./sh.js";
import { saidWords } from "../../rules/index.js";
import { against } from "./direction.js";
import { openBehind } from "../../hands.js";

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

async function setVolume(v, run, said) {
  const s = String(v).trim().toLowerCase().replace(/%$/, "");
  const now = "set s to get volume settings\nreturn (output volume of s as text) & \",\" & (output muted of s as text)";
  const before = "set levelWas to (output volume of (get volume settings)) as text"; // for "back to how it was" (levels.js); "before" is a word of AppleScript's own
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
  const [level, muted, was] = (await osascript(`${before}\n${set}\n${now} & "," & levelWas`, 8000, run)).trim().split(",");
  if (!/^\d+$/.test(level)) return { text: "error: this sound output has no volume the Mac can set (an external display or audio interface sets its own)" };
  if (set) levelChanged("volume", Number.parseInt(was, 10), Number(level));
  return { text: `ok: the volume is ${level}%${muted === "true" ? ", muted" : ""}` };
}

export async function runMacSettings(args = {}, { run = exec, said = saidWords(), behind = false } = {}) {
  if (platform.name !== "darwin") return { text: "error: mac_settings is for macOS" };
  if (args.volume !== undefined && args.volume !== "") return setVolume(args.volume, run, said);
  const id = paneId(args.page);
  if (!id) return { text: `error: no page called "${args.page ?? ""}"; open the app "System Settings" and click it in the sidebar` };
  // Asked for, so it is seen: "Open the Bluetooth settings" left them behind three windows (31 Dec 2026). While somebody works elsewhere it stays behind.
  const page = [...(behind ? ["-g"] : []), `x-apple.systempreferences:${id}`], unseen = openBehind(page)[0] === "-g";
  await run("/usr/bin/open", openBehind(page), { timeout: 8000 });
  return { app: "System Settings", text: `ok: System Settings shows ${args.page}${unseen ? " (in the background)" : ""}` };
}
