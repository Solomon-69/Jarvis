// "Open the reference in the folder Jobs for the bakery": the folder was named, and still 17 s went into finding it (names, 27 Dec 2026). So a folder that
// is spoken of goes along with the task: where it is and what it holds, also when its name was heard a little differently. Names only, no contents, and
// Documents, Desktop and Downloads are looked into only when the word "folder" was said, or when the name of one stands word for word after "in" or "from"
// ("the letters in Garden club"): every such task began with a search of 1.5 s for a folder that had just been named (28 Dec 2026).
import { readdirSync } from "node:fs";
import { inFolder, isFolder } from "./in-folder.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { alike } from "./near-names.js";

const PLACES = ["Documents", "Desktop", "Downloads"], LONGEST = 7, SURE = 0.8, MOST = 3, SHOWN = 20;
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

const plainly = (s) => String(s ?? "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const FILES = /\b(?:files?|documents?|pdfs?|excel|spreadsheets?|csv|archives?|pictures|photos)\b|\.[a-z]{3,4}\b/i, SHORTEST = 4;
/** Folders whose own name stands in the request after "in", "from" …, and those inside them that are named too. One word alone ("in work") needs talk of files. */
function outright(said, home) {
  const text = ` ${plainly(said)} `, found = [];
  for (const p of PLACES) { let list = []; try { list = readdirSync(join(home, p), { withFileTypes: true }); } catch { continue; }
    for (const d of list) {
      const n = plainly(d.name); if (!d.isDirectory() || d.name.startsWith(".") || n.length < SHORTEST || !text.includes(` ${n} `) || (!n.includes(" ") && !FILES.test(said))) continue;
      if (!new RegExp(` (?:in|into|inside|from|under|of|to) (?:the |my )?(?:(?:documents|desktop|downloads) )?${n} `, "u").test(text)) continue;
      const path = join(home, p, d.name); found.push({ path, s: 1 });
      try { for (const e of readdirSync(path, { withFileTypes: true })) { const m = plainly(e.name); if (e.isDirectory() && !e.name.startsWith(".") && m.length >= SHORTEST && m !== n && text.includes(` ${m} `)) found.push({ path: join(path, e.name), s: 1 }); } } catch { /* may not be read */ }
    } }
  return found;
}
/** What was named comes first: "Party guests.txt" is the 24th of 36. */
const namedFirst = (names, said) => { const text = ` ${plainly(said)} `, is = (n) => { const m = plainly(n.replace(/\.[^.]+$/, "")); return m.length >= SHORTEST && text.includes(` ${m} `); }; return [...names.filter(is), ...names.filter((n) => !is(n))]; };

/** [{ path, counted: "3 files and 1 folder", holds: [names], more }], the likest one for each place it was spoken of, three at most. */
export function saidFolders(said, { home = homedir() } = {}) {
  const found = outright(said, home), rows = WORD.test(String(said ?? "")) ? rowsOf(said) : [];
  if (rows.length) for (const p of PLACES) { let list = []; try { list = readdirSync(join(home, p), { withFileTypes: true }); } catch { continue; }
    for (const d of list) { if (!d.isDirectory() || d.name.startsWith(".")) continue; const s = Math.max(0, ...rows.map((r) => alike(r, d.name))); if (s >= SURE && !found.some((f) => f.path === join(home, p, d.name))) found.push({ path: join(home, p, d.name), s }); } }
  const best = found.sort((a, b) => b.s - a.s).filter((f) => f.s === 1 || f.s >= found[0].s - 0.05).slice(0, MOST);
  return best.map(({ path }) => { let holds = []; try { holds = readdirSync(path).filter((n) => !n.startsWith(".")).sort(); holds = namedFirst(holds, said); } catch { /* may not be read */ } return { path, counted: inFolder(path, holds), holds: holds.slice(0, SHOWN).map((n) => (isFolder(join(path, n)) ? `${n}/` : n)), more: Math.max(0, holds.length - SHOWN) }; });
}
