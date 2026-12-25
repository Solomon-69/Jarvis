// open_blocked_app: an app macOS refused because Apple has not checked it. The way in is System Settings › Privacy & Security › Open Anyway,
// and that press is the person's alone, like every warning of macOS about an app: this opens the page and says which button it is.
import { runMacSettings } from "./macsettings.js";

const RE = /\banyway\b|\bblocked\b|unverified|unidentified|not.?notari[sz]ed|un.?notari[sz]ed|without.{0,30}notari|malware|quand même|de todos modos/i;
export const wantsBlockedApp = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && RE.test(m.content));
export const BLOCKED_HELP = "For an app macOS blocked because Apple could not verify it (\"X Not Opened\"): opens System Settings › Privacy & Security › Open Anyway. Only when the user asks to open it anyway. If macOS wants the password or Touch ID, tell the user that this step is theirs.";
export const BLOCKED_PROPERTIES = { app: { type: "string", description: "The app's name as macOS shows it" } };

const SETTINGS = "com.apple.systempreferences";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(fn, ms, every = 150) {
  for (const end = Date.now() + ms; ;) { const v = await fn(); if (v || Date.now() > end) return v; await wait(every); }
}

export async function runBlockedApp(args = {}, { rt, run } = {}) {
  const x = rt?.engine?.x, name = String(args.app ?? "").trim().replace(/\.app$/i, "");
  if (!name) return { text: "error: app is required" };
  if (typeof x?.ax !== "function") return { text: "error: this executor cannot do that" };
  await runMacSettings({ page: "privacy and security" }, run ? { run } : {});
  const listed = await until(async () => (await x.ax(SETTINGS).catch(() => "")).split("\n").some((s) => /blocked|bloqué|bloquead/i.test(s) && s.toLowerCase().includes(name.toLowerCase())), 5000);
  if (!listed) return { text: `error: macOS does not list “${name}” as blocked. Open it once first, so macOS records it; then ask again` };
  return { app: name, text: `ok: System Settings shows “${name} was blocked”. Only the user may press “Open Anyway” there: end by telling them so, or call hand_to_user when the task goes on after it` };
}
