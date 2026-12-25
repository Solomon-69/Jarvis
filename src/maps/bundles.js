// An app's bundle id and version from its Info.plist, remembered while the file stays the same.
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { join } from "node:path";

const seen = new Map();
export function infoOf(path) {
  const file = join(path, "Contents", "Info.plist");
  let stamp;
  try { stamp = statSync(file).mtimeMs; } catch { return null; }
  const had = seen.get(path);
  if (had?.stamp === stamp) return had.info;
  let info = null;
  try {
    const get = (k) => { try { return execFileSync("/usr/bin/plutil", ["-extract", k, "raw", "-o", "-", file], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
    const id = get("CFBundleIdentifier");
    info = id ? { id, version: get("CFBundleShortVersionString"), needs: get("LSMinimumSystemVersion"), hidden: /^(?:1|true|yes)$/i.test(get("LSUIElement")) || /^(?:1|true|yes)$/i.test(get("LSBackgroundOnly")) } : null;
  } catch { /* unreadable: no map */ }
  seen.set(path, { stamp, info });
  return info;
}
export const bundleOf = (path) => infoOf(path)?.id ?? null;
