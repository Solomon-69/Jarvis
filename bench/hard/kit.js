// What the hard jobs need: a folder of their own in Documents, made afresh before each job, and ways to read an app's state back that
// do not go through Jarvis. Only this folder and things a job made itself are ever changed or removed.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export const NAME = "Jarvis speed test";
export const DIR = join(homedir(), "Documents", NAME);
export const at = (...p) => join(DIR, ...p);
export const has = (...p) => existsSync(at(...p));
export const read = (...p) => { try { return readFileSync(at(...p), "utf8"); } catch { return ""; } };
export const list = (...p) => { try { return readdirSync(at(...p)).filter((f) => !f.startsWith(".")).sort(); } catch { return []; } };
export const put = (name, text) => { mkdirSync(join(at(name), ".."), { recursive: true }); writeFileSync(at(name), text); };
export const sh = (cmd, args, ms = 15000) => { try { return execFileSync(cmd, args, { encoding: "utf8", timeout: ms, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
export const osa = (script, ms = 8000) => new Promise((ok) => execFile("osascript", ["-e", script], { timeout: ms }, (e, out) => ok(e ? "" : String(out).trim())));
export const show = (...args) => sh("open", ["-g", ...args]);
export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Only these are told to quit by a script: each further app would make macOS ask whether Claude may control it. The others hold no documents.
const SCRIPTED = new Set(["Safari", "TextEdit", "Numbers", "Pages", "Preview", "QuickTime Player"]);
export const quit = async (app) => { if (sh("pgrep", ["-x", app])) { if (SCRIPTED.has(app)) await osa(`tell application "${app}" to quit saving no`); else sh("pkill", ["-TERM", "-x", app]); } for (let i = 0; i < 40 && sh("pgrep", ["-x", app]); i++) await wait(150); };
/** Opens one of the job's pages in Safari and waits until it is the page in front. */
export async function page(name, title) { for (let i = 0; i < 3; i++) { show("-a", "Safari", at(name)); for (let k = 0; k < 20; k++) { await wait(300); if ((await osa('tell application "Safari" to get name of front document')).startsWith(title)) return; } } }
export const url = () => osa('tell application "Safari" to get URL of front document');
export const urls = () => osa('tell application "Safari" to get URL of every tab of every window');

export function fresh() { rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true }); }

/** Picture and film material, made once per Mac by ffmpeg; tools/pack.sh puts it in media/, for a Mac without ffmpeg. */
export function media(name, args) {
  const kept = join(import.meta.dirname, "media", name), file = existsSync(kept) ? kept : join(tmpdir(), `jarvis-hard-${name}`);
  if (!existsSync(file)) sh("/opt/homebrew/bin/ffmpeg", ["-y", "-loglevel", "error", ...args, file], 60000);
  sh("cp", [file, at(name)]);
}

export const colour = (c, size = "640x480") => ["-f", "lavfi", "-i", `color=c=${c}:s=${size}`, "-frames:v", "1"];

/** A text table as a real PDF, with words that can be read out of it. */
export function pdf(name, lines) {
  put("t.txt", `${lines.join("\n")}\n`);
  try { writeFileSync(at(name), execFileSync("/usr/sbin/cupsfilter", ["-m", "application/pdf", at("t.txt")], { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 })); } catch { /* the job then fails its check */ }
  rmSync(at("t.txt"), { force: true });
}

/** Closes the untitled documents this bench made in Numbers or Pages (they come back when the app opens again), and only those. */
export const closeOwn = (id, words) => osa(`tell application id "${id}"
  repeat with d in (documents whose name starts with "Untitled")
    set t to ""
    try
      ${id.endsWith("Pages") ? "set t to body text of d" : "set t to (value of every cell of table 1 of sheet 1 of d) as text"}
    end try
    if ${words.map((w) => `t contains "${w}"`).join(" or ")} then close d saving no
  end repeat
end tell`);
