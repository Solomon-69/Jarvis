// "Make the seating plan from Party guests.txt in Garden club": the folder's names go along with the task (said-folders.js), and still the first step was always to
// read that one file, 1.2 to 1.6 s of waiting for something the request itself had asked for (28 Dec 2026). So a small text file that is named in full, with its
// ending, goes along as well. Only that: no file that was not named, none whose name speaks of secrets, and none that is only to be moved or thrown away.
import { readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const KINDS = new Set([".txt", ".md", ".csv"]), MOST_BYTES = 6000, MOST = 2;
const SECRET = /pass(?:word|code|wort)|secret|private|\bpins?\b|\bkeys?\b|login|token|recovery/i;
const NOT_READ = /\b(?:delete|bin|trash|throw|remove|rename|move|send|attach|print|open(?!\s+it))\b/i, MAKES = /\b(?:make|create|write|read|find|work out|change|translate|proofread|summari[sz]e|compare|tell|which|who|what|when|how)\b/i;
const flat = (s) => String(s ?? "").normalize("NFC").toLowerCase().replace(/\s+/g, " ");

/** [{ path, text }] of the files named in the request that lie in the folders named there. `folders`: what saidFolders found. */
export function saidFiles(said, folders) {
  let text = ` ${flat(said)}`; const out = [];
  if (!MAKES.test(text) || (NOT_READ.test(text.replace(/\b(?:don't|do not|never|without)\b[^.,;]*/g, "")))) return out;
  const all = (folders ?? []).flatMap((f) => f.holds.map((n) => ({ f, n }))).sort((a, b) => b.n.length - a.n.length); // "Guests.txt" is not meant by "Party guests.txt"
  for (const { f, n } of all) {
    if (out.length === MOST) break;
    const at = text.indexOf(flat(n)); if (at < 1 || /[\p{L}\p{N}_-]/u.test(text[at - 1]) || /[\p{L}\p{N}]/u.test(text[at + flat(n).length] ?? "")) continue;
    text = text.slice(0, at) + "·".repeat(flat(n).length) + text.slice(at + flat(n).length);
    if (!KINDS.has(extname(n).toLowerCase()) || SECRET.test(n)) continue;
    const path = join(f.path, n);
    try { const s = statSync(path); if (!s.isFile() || !s.size || s.size > MOST_BYTES) continue; out.push({ path, text: new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path)) }); } catch { /* read in the usual way */ }
  }
  return out;
}
