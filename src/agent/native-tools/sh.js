// Shared shell, AppleScript, JXA and home-path safety helpers for native agent tools.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, normalize, relative, resolve } from "node:path";
import { applescript, jxa as runJxa } from "../../osa/pool.js";
import { mayScript } from "./may-script.js";

export function exec(cmd, args = [], opts = {}) {
  const { timeout = 30000, env } = opts;
  return new Promise((ok, fail) => {
    execFile(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024, ...(env && { env }) }, (err, stdout, stderr) => {
      if (err) fail(new Error((stderr || err.message || "").toString().trim()));
      else ok(stdout.toString().trim());
    });
  });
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

// Numbers, Pages and Keynote have two bundle ids: com.apple.Numbers in the newer edition, com.apple.iWork.Numbers in the App Store one
// most Macs have. A script names the newer; when it does not compile (no such app here), the older is used, and remembered.
const IWORK = /com\.apple\.(Numbers|Pages|Keynote)\b/g, older = new Set();
export async function osascript(script, timeout = 30000, run = exec) {
  const named = [...new Set([...script.matchAll(IWORK)].map((m) => m[1]))];
  const as = (list) => script.replace(IWORK, (id, app) => (list.has(app) ? `com.apple.iWork.${app}` : id));
  try { return await plain(as(older), timeout, run); } catch (e) {
    if (!named.length || named.every((a) => older.has(a)) || !/syntax error|-1728|get application id/i.test(e.message)) throw e;
    const out = await plain(as(new Set(named)), timeout, run);
    named.forEach((a) => older.add(a));
    return out;
  }
}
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

export const joinHome = (sub, home = homedir()) => join(resolve(home), sub);
