// Shared shell, AppleScript, JXA and home-path safety helpers for native agent tools.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, normalize, relative, resolve } from "node:path";
import { applescript, jxa as runJxa } from "../../osa/pool.js";
import { newestInScript, newestOf, openTarget } from "../../platform/newest.js";
import { mayScript } from "./may-script.js";

export function exec(cmd, args = [], opts = {}) {
  const { timeout = 30000, env, part, partly } = opts; // `part`: stopped for its time, what has come till then counts, with this said behind it
  // `partly`: grep and diff end with 1 for "nothing found" and "they differ", which is an answer, and grep with 2 when one file of many could not be read.
  return new Promise((ok, fail) => {
    execFile(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024, ...(env && { env }) }, (err, stdout, stderr) => {
      if (err?.killed && part) ok(`${stdout.toString().trim()}\n${part}`.trim());
      else if (partly && err?.code === 1 && !String(stderr).trim()) ok(stdout.toString().trim());
      else if (partly && err?.code === 2 && String(stdout).trim()) ok(`${stdout.toString().trim()}\n${partly}`);
      else if (err) fail(new Error((stderr || err.message || "").toString().trim()));
      else ok(stdout.toString().trim());
    });
  });
}

const opener = (file) => runJxa(`ObjC.import("AppKit"); function run([f]) { const u = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.fileURLWithPath(f)); return u.isNil() ? "" : ObjC.unwrap(u.path); }`, [file], { timeout: 3000 });
/** Arguments of `open` for a file: in `app`, else in the app macOS has for such files, and of that the newest version. */
export async function openFileArgs(file, { app = null, of = newestOf, ask = process.env.NODE_TEST_CONTEXT ? async () => "" : opener } = {}) {
  if (app) return [...openTarget(app, of), file];
  const by = await ask(file).catch(() => ""), newest = by ? of(by) : null;
  return newest?.older.length ? ["-a", newest.path, file] : [file];
}

// Quote a string literal for AppleScript.
export const asq = (s) => `"${String(s ?? "").replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

// AppleScript and JXA run in the service's resident osascript worker (src/osa/pool.js), never in a
// new osascript per call. A test passes its own `run` and sees the osascript command it stands for.
const plain = async (script, timeout, run) => {
  if (run !== exec) return run("/usr/bin/osascript", ["-e", script], { timeout });
  await mayScript(script);
  return applescript(script, { timeout });
};

// A script talks to the newest version of an app that is on this Mac, and never falls back to an older one when it fails.
export const osascript = (script, timeout = 30000, run = exec) => plain(newestInScript(script), timeout, run);
export const jxa = async (script, timeout = 30000, run = exec) =>
  run === exec ? (await mayScript(script), runJxa(script, [], { timeout })) : run("/usr/bin/osascript", ["-l", "JavaScript", "-e", script], { timeout });

const BLOCKED_SEGMENTS = new Set([".ssh", ".gnupg", ".aws", ".kube", ".config", "Keychains"]);

// Resolve a user-supplied path inside the user's home directory. Rejects paths outside home
// and sensitive config/credential directories. When `searchDesktop` is true and a relative path
// does not exist directly under home, also checks ~/Desktop and ~/Documents.
export function resolveHomePath(raw, { home = homedir(), searchDesktop = false, exists = existsSync } = {}) {
  let s = String(raw ?? "").trim();
  if (!s) throw new Error("path is required");
  if (/^file:\/\//i.test(s)) {
    try { s = decodeURIComponent(s.replace(/^file:\/\//i, "")); } catch { s = s.replace(/^file:\/\//i, ""); }
  }
  const homeAbs = resolve(home);
  let target;
  if (s === "~") target = homeAbs;
  else if (s.startsWith("~/") || s.startsWith("~\\")) target = resolve(homeAbs, s.slice(2));
  else if (isAbsolute(s)) target = resolve(s);
  else {
    const candidates = [resolve(homeAbs, s)];
    if (searchDesktop) candidates.push(resolve(homeAbs, "Desktop", s), resolve(homeAbs, "Documents", s));
    target = candidates.find((c) => exists(c)) ?? candidates[0];
  }
  const rel = relative(homeAbs, normalize(target));
  if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`path must stay inside the home folder: ${raw}`);
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  if (parts.some((p) => BLOCKED_SEGMENTS.has(p))) throw new Error(`refused sensitive path: ${raw}`);
  return target;
}
