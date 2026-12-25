// Two versions of one app on a Mac (Numbers 14 beside Numbers Creator Studio 16, Premiere Pro 2026 beside 2027): Jarvis always takes the
// newest that this macOS can run, whatever name or bundle id it was asked for by, and never the older one (founder 2026-12-25). Worked out
// from the version numbers in the apps themselves. A Mac with only one version, even an old one, gets that one.
//   newestOf("Numbers") -> {name, path, id, version, older: ["com.apple.iWork.Numbers"]}; null when there is nothing to choose
import { execFileSync } from "node:child_process";
import { readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { infoOf } from "../maps/bundles.js";

export const DIRS = ["/Applications", "/Applications/Utilities", "/System/Applications", "/System/Applications/Utilities", join(homedir(), "Applications"), "/System/Library/CoreServices/Applications", "/System/Cryptexes/App/System/Applications"];
const stampOf = (d) => { try { return statSync(d).mtimeMs; } catch { return 0; } };
const macVersion = () => { try { return execFileSync("/usr/bin/sw_vers", ["-productVersion"], { encoding: "utf8", timeout: 3000 }).trim(); } catch { return ""; } };

/** 16.0 against 14.5, number by number: above zero when `a` is newer. */
export function compareVersions(a, b) {
  const x = String(a ?? "").split(/[^\d]+/).filter(Boolean).map(Number), y = String(b ?? "").split(/[^\d]+/).filter(Boolean).map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
const bare = (name) => String(name).toLowerCase().replace(/\.app$/, "").replace(/(?:\s+v?\d+(?:\.\d+)*)+$/, "").trim(); // "Adobe Premiere Pro 2027" -> "adobe premiere pro"
const squash = (s) => s.replace(/[^\p{L}\d]/gu, "");
/** Maker and product of a bundle id, without what is between them or the version after them: com.apple.iWork.Numbers -> com.apple.numbers. */
export function productOf(id) {
  const parts = String(id ?? "").toLowerCase().split(".");
  while (parts.length > 2 && /^\d+$/.test(parts.at(-1))) parts.pop();
  parts.push(parts.pop().replace(/(?<=\D)\d+$/, "")); // com.microsoft.teams2
  return parts.length > 3 ? [...parts.slice(0, 2), parts.at(-1)].join(".") : parts.join(".");
}
const nameFits = (a, b) => a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
/** Two versions of one app: the same id, or the same maker and product under one name ("Numbers", "Numbers Creator Studio"). */
export const sameApp = (a, b) => a.id === b.id || (productOf(a.id) === productOf(b.id) && nameFits(bare(a.name), bare(b.name)));

export function createNewest({ dirs = DIRS, list = readdirSync, info = infoOf, stamp = stampOf, os = macVersion, real = realpathSync } = {}) {
  let apps = [], seen = null, found = new Map(), system = null;
  const read = () => {
    const now = dirs.map(stamp).join();
    if (now === seen) return;
    [seen, found, apps] = [now, new Map(), []];
    const look = (d, deep) => {
      let names; try { names = list(d); } catch { return; }
      for (const n of names) if (n.endsWith(".app")) apps.push({ name: n.slice(0, -4), path: join(d, n) }); else if (deep && !n.includes(".")) look(join(d, n), false);
    };
    dirs.forEach((d) => look(d, d.endsWith("/Applications")));
  };
  const known = (a) => { const i = info(a.path); return i ? { ...a, id: i.id, version: i.version, needs: i.needs } : null; };
  const runs = (a) => !a.needs || compareVersions(system ??= os(), a.needs) >= 0;
  function choose(asked) {
    const q = String(asked).trim(), byPath = q.endsWith(".app"), wanted = bare(byPath ? basename(q) : q), isId = !byPath && /^[\w-]+(?:\.[\w-]+){2,}$/.test(q);
    const word = isId ? squash(productOf(q).split(".").at(-1)) : squash(wanted);
    if (word.length < 2) return null;
    // Only apps of about that name are opened to be read.
    const near = apps.filter((a) => { const n = squash(bare(a.name)); return n.includes(word) || (n.length > 2 && word.includes(n)); }).map(known).filter(Boolean);
    const first = isId ? near.find((a) => a.id.toLowerCase() === q.toLowerCase()) ?? near.find((a) => productOf(a.id) === productOf(q))
      : near.find((a) => a.name.toLowerCase() === q.toLowerCase()) ?? near.find((a) => bare(a.name) === wanted) ?? near.find((a) => a.id.toLowerCase().endsWith(`.${word}`) && nameFits(bare(a.name), wanted));
    if (!first) return null;
    const family = near.filter((a) => sameApp(a, first)), able = family.filter(runs);
    const best = (able.length ? able : family).reduce((x, y) => (compareVersions(y.version, x.version) > 0 ? y : x));
    const place = (a) => { try { return real(a.path); } catch { return a.path; } };
    const older = family.filter((a) => a !== best && place(a) !== place(best) && compareVersions(a.version, best.version) !== 0);
    // Nothing to choose, and the name or id asked for is the app's own: the Mac finds it by itself.
    if (!older.length && [best.name.toLowerCase(), best.id.toLowerCase()].includes(q.toLowerCase())) return null;
    if (!older.length && byPath) return null;
    return { name: best.name, path: best.path, id: best.id, version: best.version, older: [...new Set(older.map((a) => a.id))].filter((id) => id !== best.id) };
  }
  return (asked) => {
    if (!asked) return null;
    read();
    const k = String(asked);
    if (!found.has(k)) found.set(k, choose(k));
    return found.get(k);
  };
}

// The unit tests see no apps of the Mac they run on; those of this file bring their own.
export const newestOf = process.platform === "darwin" && !process.env.NODE_TEST_CONTEXT ? createNewest() : () => null;

/** What names an app to the helper: the id of its newest version, or its place when two versions share one id. */
export function newestName(app, of = newestOf) {
  const n = typeof app === "string" ? of(app) : null;
  return n ? (n.older.length ? n.id : n.path) : app;
}
/** The arguments of `open` that name an app: -a with the place of the newest version, else -b for an id and -a for a name. */
export function openTarget(app, of = newestOf) {
  const a = String(app), n = of(a);
  if (n) return ["-a", n.path];
  return /^[\w-]+(?:\.[\w-]+)+$/.test(a) && !a.endsWith(".app") ? ["-b", a] : ["-a", a];
}
const IN_SCRIPT = /(\bapplication\s+(?:id\s+)?|\bApplication\()"([^"\n]+)"/g;
/** A script that talks to an app by name or id talks to its newest version. */
export const newestInScript = (script, of = newestOf) => String(script).replace(IN_SCRIPT, (all, before, app) => {
  const n = of(app);
  return !n ? all : before.startsWith("App") ? `${before}"${n.id}"` : `application id "${n.id}"`;
});
