// Installed macOS apps by name, for early voice actions (early.js): "open Pinterest" starts early only when an
// app of that name is installed. Read from the Applications folders, at most once a minute.
import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const DIRS = ["/Applications", "/System/Applications", "/System/Applications/Utilities", join(homedir(), "Applications")];
const TTL_MS = 60_000;

/** A lookup `name -> installed app name | null`, case ignored. `dirs` and `now` for tests. */
export function darwinApps({ dirs = DIRS, now = Date.now } = {}) {
  let names = null, at = 0;
  const read = () => {
    const m = new Map([["finder", "Finder"]]); // it lives in none of these folders
    for (const d of dirs) {
      let list = [];
      try { list = readdirSync(d); } catch { continue; }
      for (const f of list) if (f.endsWith(".app")) m.set(f.slice(0, -4).toLowerCase(), f.slice(0, -4));
    }
    return m;
  };
  return (name) => {
    if (!names || now() - at > TTL_MS) { names = read(); at = now(); }
    const k = String(name).trim().toLowerCase(), one = k.replace(/\s/g, "");
    if (names.has(k) || one.length < 5) return names.get(k) ?? null;
    for (const [n, app] of names) if (n.replace(/\s/g, "") === one) return app; // "fontbook", "text edit"
    return null;
  };
}
