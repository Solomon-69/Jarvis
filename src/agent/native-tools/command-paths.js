// Which files the Mac's own commands (command.js) may touch: the person's own folders, their disks and the apps. The real place counts, after
// every link and in the disk's own spelling, so no way round leads to keys, mail, browser data or the settings of a program.
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, normalize } from "node:path";

const APPS = ["/applications", "/system/applications"];
const SECRET = /\.(?:pem|p12|pfx|p8|keychain(?:-db)?|kdbx|mobileprovision|ovpn)$|^id_(?:rsa|dsa|ecdsa|ed25519)|credential|(?<!\p{L})(?:secrets?|tokens?)(?!\p{L})/iu;
const KEYS = /\.key$/i; // also the ending of a Keynote file: only its contents are left alone
const CLOUD = "library/mobile documents/com~apple~clouddocs";
const under = (p, root) => p === root || p.startsWith(`${root}/`);

/** The real place of a path that may not be there yet: that of the nearest folder that is, with the rest behind it. */
export function realPlace(path, real = realpathSync.native) {
  const rest = [];
  for (let p = normalize(path); ; p = dirname(p)) {
    try { return join(real(p), ...rest); } catch { if (dirname(p) === p) return normalize(path); rest.unshift(basename(p)); }
  }
}

/** The full path when a command may use it; throws otherwise. `write`: something is made or moved there. */
export function safePath(raw, { home = homedir(), write = false, contents = false, real } = {}) {
  const s = String(raw);
  if (!/^(?:~(?:\/|$)|\/)/.test(s)) throw new Error(`a path begins with ~ or /: ${s.slice(0, 80)}`);
  const full = realPlace(s.startsWith("~") ? join(home, s.slice(1)) : s, real), low = full.toLowerCase(), own = realPlace(home, real).toLowerCase();
  const inHome = under(low, own), rel = inHome ? low.slice(own.length + 1) : low;
  if (!inHome && !low.startsWith("/volumes/") && (write || !APPS.some((a) => under(low, a)))) throw new Error(`path must stay inside the home folder: ${s.slice(0, 80)}`);
  const cloud = inHome && under(rel, CLOUD), parts = (cloud ? rel.slice(CLOUD.length) : rel).split("/").filter(Boolean);
  if (parts.some((p) => p.startsWith(".")) || (inHome && !cloud && parts[0] === "library") || SECRET.test(parts.at(-1) ?? "") || (contents && KEYS.test(low))) throw new Error(`this place may hold sensitive data: ${s.slice(0, 80)}`);
  if (write && !parts.length) throw new Error("give a place inside a folder");
  return full;
}
