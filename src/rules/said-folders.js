// "Open the reference in the folder Jobs for the bakery": the folder was named, and still 17 s went into finding it (names, 27 Dec 2026). So a folder that
// is spoken of goes along with the task: where it is and what it holds, also when its name was heard a little differently. Names only, no contents, and
// Documents, Desktop and Downloads are looked into only when the word "folder" was said.
import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { alike } from "./near-names.js";

const PLACES = ["Documents", "Desktop", "Downloads"], LONGEST = 7, SURE = 0.8, MOST = 2, SHOWN = 20;
const WORD = /\b(?:folder|dossier|carpeta|ordner)\b/iu, BREAK = /[,.;:!?]$/;

/** The rows of words that may be the name: those after "folder (called)", and those before it ("the lake trip folder"). */
export function rowsOf(said) {
  const words = String(said ?? "").split(/\s+/).filter(Boolean), out = [];
  for (let i = 0; i < words.length; i++) {
    if (!WORD.test(words[i])) continue;
    let from = i + 1; if (!BREAK.test(words[i])) { while (/^(?:called|named|appelé|llamada|genannt)$/i.test(words[from] ?? "")) from++; for (let n = 1, row = ""; n <= LONGEST && words[from + n - 1]; n++) { const w = words[from + n - 1]; row += `${row && " "}${w}`; out.push(row.replace(/[,.;:!?]+$/, "")); if (BREAK.test(w)) break; } }
    for (let n = 1; n <= LONGEST && i - n >= 0 && !BREAK.test(words[i - n]); n++) out.push(words.slice(i - n, i).join(" "));
  }
  return [...new Set(out)];
}

/** [{ path, holds: [names], more }], the likest one for each place it was spoken of, two at most. */
export function saidFolders(said, { home = homedir() } = {}) {
  if (!WORD.test(String(said ?? ""))) return [];
  const rows = rowsOf(said), found = [];
  for (const p of PLACES) { let list = []; try { list = readdirSync(join(home, p), { withFileTypes: true }); } catch { continue; }
    for (const d of list) { if (!d.isDirectory() || d.name.startsWith(".")) continue; const s = Math.max(0, ...rows.map((r) => alike(r, d.name))); if (s >= SURE) found.push({ path: join(home, p, d.name), s }); } }
  const best = found.sort((a, b) => b.s - a.s).filter((f) => f.s === 1 || f.s >= found[0].s - 0.05).slice(0, MOST);
  return best.map(({ path }) => { let holds = []; try { holds = readdirSync(path).filter((n) => !n.startsWith(".")).sort(); } catch { /* may not be read */ } return { path, holds: holds.slice(0, SHOWN), more: Math.max(0, holds.length - SHOWN) }; });
}
