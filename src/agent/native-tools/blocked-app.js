// open_blocked_app: opens an app macOS refused because Apple has not checked it, the way a person does it: System
// Settings › Privacy & Security › Open Anyway, then Open Anyway again in the question that follows. Every press goes through the
// guarded click, so it happens only when the user's own words ask for it (src/rules/). When macOS then wants the Mac's
// password or Touch ID, that step is the user's. Nothing about Gatekeeper is switched off, and no file's download mark is removed.
import { runMacSettings } from "./macsettings.js";

const RE = /\banyway\b|\bblocked\b|unverified|unidentified|not.?notari[sz]ed|un.?notari[sz]ed|without.{0,30}notari|malware|quand même|de todos modos/i;
export const wantsBlockedApp = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && RE.test(m.content));
export const BLOCKED_HELP = "Open an app that macOS blocked because Apple could not verify it (\"X Not Opened\"), through System Settings › Privacy & Security › Open Anyway. Only when the user asks to open it anyway. If macOS wants the password or Touch ID, tell the user that this step is theirs.";
export const BLOCKED_PROPERTIES = { app: { type: "string", description: "The app's name as macOS shows it" } };

const SETTINGS = "com.apple.systempreferences";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const indexOf = (line) => Number(line.trim().split(" ")[0]);

async function until(fn, ms, every = 150) {
  for (const end = Date.now() + ms; ;) { const v = await fn(); if (v || Date.now() > end) return v; await wait(every); }
}

export async function runBlockedApp(args = {}, { rt, run } = {}) {
  const x = rt?.engine?.x, name = String(args.app ?? "").trim().replace(/\.app$/i, "");
  if (!name) return { text: "error: app is required" };
  if (typeof x?.popups !== "function") return { text: "error: this executor cannot do that" };
  const press = (app, i) => (rt.run ? rt.run(() => x.click(app, i), { reset: false, app, label: "Jarvis open_blocked_app" }) : x.click(app, i));
  // The "Not Opened" window first: its Done leaves the app where it is.
  const first = (await x.popups()).find((p) => !p.password && p.text.toLowerCase().includes(name.toLowerCase()) && p.buttons.includes("Done"));
  if (first) { const l = (await x.ax(first.app)).split("\n").find((s) => /\d+ button Done\b/.test(s)); if (l) await press(first.app, indexOf(l)); }
  await runMacSettings({ page: "privacy and security" }, { ...(run && { run }), behind: true });
  const at = await until(async () => {
    const lines = (await x.ax(SETTINGS).catch(() => "")).split("\n");
    const i = lines.findIndex((s) => /blocked|bloqué|bloquead/i.test(s) && s.toLowerCase().includes(name.toLowerCase()));
    const b = i < 0 ? null : lines.slice(i, i + 4).find((s) => /button .*(?:Open Anyway|Ouvrir quand même|Abrir (?:igualmente|de todos modos))/i.test(s));
    return b ? indexOf(b) : null;
  }, 5000);
  if (at === null) return { text: `error: macOS does not list “${name}” as blocked. Open it once first, so macOS records it; then ask again` };
  await press(SETTINGS, at);
  const next = await until(async () => (await x.popups()).find((p) => p.password || p.buttons.some((b) => /anyway|quand même|de todos modos/i.test(b))), 4000);
  if (next && !next.password) {
    const l = (await x.ax(next.app)).split("\n").find((s) => /\d+ button (?:Open Anyway|Ouvrir quand même|Abrir (?:igualmente|de todos modos))/i.test(s));
    if (l) await press(next.app, indexOf(l));
  }
  if (await until(async () => (await x.popups()).some((p) => p.password), 2500)) return { text: `ok: “${name}” is cleared up to the last step: macOS now wants the Mac's password or Touch ID, which only the user can give. It opens right after` };
  return { app: name, text: `ok: “${name}” was allowed; macOS opens it now` };
}
