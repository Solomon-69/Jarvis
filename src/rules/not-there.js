// A file that is not there cost 17 to 20 s: "file not found" was followed by five to seven more searches of the same places (28 Dec 2026, club cup and camp
// kitchen). So the first answer looks everywhere at once: names in the folder and below it, names in the whole home folder, and the texts of that folder. It
// says what was searched, only what really was, and that nothing is left to search. Nothing is guessed: Claude chooses, or tells the user.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { alike, nearNames } from "./near-names.js";

const DEEP = 7, ENTRIES = 4000, TEXTS = 500, TEXT_BYTES = 60_000, MOST = 5, LIKE = 0.4, SURE = 0.8, WAIT_MS = 1500;
const PLAIN = new Set([".txt", ".md", ".csv"]), NOISE = /\/(?:Library|node_modules)\/|\/\./;
const SECRET = /pass(?:word|code|wort)|secret|\bpins?\b|\bkeys?\b|login|token|recovery/i;

/** Everything below `dir`, eight folders deep; `whole` is false when there was more. */
function below(dir) {
  const out = []; let whole = true, level = [dir];
  for (let d = 0; d <= DEEP && level.length; d++) {
    const next = [];
    for (const at of level) {
      let list = []; try { list = readdirSync(at, { withFileTypes: true }); } catch { whole = false; continue; }
      for (const e of list) { if (e.name.startsWith(".") || e.name === "node_modules") continue; if (out.length >= ENTRIES) return { out, whole: false }; const p = join(at, e.name); out.push({ p, folder: e.isDirectory() }); if (e.isDirectory()) next.push(p); }
    }
    level = next;
  }
  return { out, whole: whole && !level.length };
}
const flat = (s) => s.normalize("NFC").toLowerCase();
function mentions(files, words) {
  const out = []; let read = 0, whole = true;
  for (const f of files) {
    if (read === TEXTS) return { out, whole: false };
    try { if (statSync(f).size > TEXT_BYTES) { whole = false; continue; } read++; const t = flat(readFileSync(f, "utf8")); if (words.every((w) => t.includes(w))) out.push(f); } catch { whole = false; }
  }
  return { out, whole };
}

/** The answer for a file that is not there. `run`: starts a program (sh.js exec). */
export async function notAnywhere(file, { home, run }) {
  const name = basename(file, extname(file)), dir = dirname(file), there = existsSync(dir) && dir !== home, short = (p) => p.replace(home, "~");
  const tree = there ? below(dir) : { out: [], whole: false }, words = flat(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
  let spot = null;
  const q = name.replace(/["\\*]/g, "").trim();
  if (q) try { spot = (await run("/usr/bin/mdfind", ["-onlyin", home, `kMDItemFSName == "*${q}*"cd`], { timeout: WAIT_MS })).split("\n").filter((f) => f && !NOISE.test(f.slice(home.length)) && existsSync(f)); } catch { /* Spotlight is off or too slow: not counted as searched */ }
  const score = new Map(); for (const p of [...nearNames(file, { home }), ...tree.out.map((e) => e.p), ...(spot ?? [])]) { const s = Math.max(alike(name, basename(p)), spot?.includes(p) ? SURE : 0); if (s >= LIKE && p !== dir) score.set(p, s); }
  const near = [...score].sort((a, b) => b[1] - a[1]).slice(0, MOST), text = words.length ? mentions(tree.out.filter((e) => !e.folder && PLAIN.has(extname(e.p).toLowerCase()) && !SECRET.test(basename(e.p))).map((e) => e.p), words) : { out: [], whole: false };
  const looked = [tree.whole && `every name in ${short(dir)} and below`, spot && "every name in the home folder", tree.whole && text.whole && "the plain texts in that folder"].filter(Boolean);
  const parts = [`error: file not found: ${short(file)}`];
  if (near.length) parts.push(`${near[0][1] >= SURE ? "Very likely meant" : "Names a little like it"}: ${near.map(([p]) => short(p)).join(" | ")}`);
  if (text.out.length) parts.push(`Its words stand in: ${text.out.slice(0, MOST).map(short).join(" | ")}`);
  if (looked.length) parts.push(`Searched already: ${looked.join("; ")}`);
  if (tree.whole && spot && !(near[0]?.[1] >= SURE)) parts.push(`${near.length || text.out.length ? "If none of these is meant, it" : "It"} is not in the home folder: search no further and tell the user now`);
  return parts.join(". ");
}
