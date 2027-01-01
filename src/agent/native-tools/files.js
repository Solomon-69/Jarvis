// Cross-platform safe file operations (list, batch rename, PDF text extraction) inside the user's home folder.
import { homedir } from "node:os";
import { notThere } from "../../rules/near-names.js";
import { notAnywhere } from "../../rules/not-there.js";
import { lowName } from "../../rules/file-names.js";
import { pdfText } from "./pdf-text.js";
import { existsSync, readdirSync, renameSync, statSync } from "node:fs";
import { isOwnFile, movedOwn } from "../../rules/own-files.js";
import { basename, extname, join } from "node:path";
import { platform } from "../../platform/index.js";
import { inFolder, isFolder } from "../../rules/in-folder.js";
import { isMore, runMore } from "./files-more.js";
import { asq, exec, jxa, osascript, resolveHomePath } from "./sh.js";

const FILES_RE = /重命名|改名|批量|文件夹|目录|\b(rename|files?|folders?|directory|directories|pdf)\b/i;

export const wantsFiles = (messages) =>
  messages.some((m) => m.role === "user" && typeof m.content === "string" && FILES_RE.test(m.content));

export const FILES_HELP = "Work with files inside the user's home folder without Finder: list a folder, find files by words (query), read a document, PDF, Excel or PowerPoint file as text or every document of a folder in one call (path: the folder), make_folder, move files (names or patterns such as *.png) into a folder (to), batch-rename, append text to a text file, write a new text file, Word file, web page or PDF (.txt, .docx, .html, .pdf; text with # headings, | tables | and {red: coloured words}, or pages: each on its own page; the same letter for everybody in a list: ONE call, text with {Name} and {Amount:0.00} for its headings, each: the list file, without: {Amount: '<50'}), change words in a text, Word or web file that is there (path, changes; in a Word file color: 'blue' too; several files: ONE call, path the folder and files [{file, changes}], or names and changes when it is the same in each), unzip archives (path: one or the folder of them, to, names: only these, such as *.pdf, all together in to; broken ones are named, PDFs come with their pages), or make one PDF out of others (pdf: join, reorder, take pages out, turn). " +
  "Use rename to rename multiple files in one call instead of renaming one by one in Finder/Explorer. Use read_pdf to read tables or text from a PDF directly.";

export const FILES_PROPERTIES = {
  action: { type: "string", enum: ["list", "find", "read", "rename", "move", "make_folder", "read_pdf", "zip", "picture", "pdf", "append", "write", "change", "unzip"] },
  path: { type: "string", description: "The folder, or the file; relative to ~, Desktop or Documents" },
  query: { type: "string", description: "find: words in the file name or text" },
  names: { type: "array", items: { type: "string" }, description: "move, picture, unzip: names or patterns (*.png); change: files that get the same changes" },
  to: { type: "string", description: "move: the folder to move into, made when missing; zip, picture, pdf: the new file's name; a folder of pictures: \"Small/*.jpg\"" },
  files: { type: "array", description: "pdf: the PDFs and pictures in their order, each a name or {file, pages: \"2-4, 7\", turn}; change: [{file, changes}]", items: {} },
  zip: { type: "boolean", description: "move: also zip `to`" },
  turn: { type: "string", enum: ["right", "left", "around"], description: "picture: turn it" },
  itself: { type: "boolean", description: "picture: turn the file itself and give it the name in to, no copy" },
  width: { type: "number", description: "picture: new width in pixels" },
  text: { type: "string", description: "append, write: the lines; {red: words} is coloured in .docx, .pdf" }, pages: { type: "array", items: { type: "string" } }, each: { type: "string", description: "write a .pdf: a list file, one page for each line" }, only: { type: "object" }, without: { type: "object" }, changes: { type: "array", items: { type: "object" }, description: "change: [{from: exact words there, to, all?, color? (Word file)}]; from \"\" adds a last line" }, undo: { type: "boolean" },
  renames: {
    type: "array",
    description: "rename: names inside path; never overwrites",
    items: {
      type: "object",
      properties: { from: { type: "string" }, to: { type: "string" } },
      required: ["from", "to"],
    },
  },
};

function validName(name) {
  return typeof name === "string" && name.length > 0 && !name.includes("/") && !name.includes("\\") && name !== "." && name !== "..";
}

// Find an open PDF's path in macOS Preview when the user only named the file (e.g. "sales.pdf").
async function findOpenPreviewPdf(name, run) {
  const out = await osascript(`tell application id "com.apple.Preview"
    set out to {}
    repeat with d in documents
      try
        set end of out to (name of d) & tab & (path of d)
      end try
    end repeat
    set AppleScript's text item delimiters to linefeed
    return out as text
  end tell`, 10000, run).catch(() => "");
  const want = lowName(basename(name));
  for (const line of out.split("\n").filter(Boolean)) {
    const [docName, docPath] = line.split("\t");
    if (docPath && (lowName(docName) === want || lowName(basename(docPath)) === want)) return docPath;
  }
  return null;
}

// rename_all: every visible file in dir, sorted by name, renamed to pattern with {n} = start, start + 1, ...;
// keep_extension (default true) keeps the extension each file has.
export function patternPairs(dir, { pattern, start = 1, keep_extension = true } = {}) {
  if (typeof pattern !== "string" || !pattern.includes("{n}") || /[\\/]/.test(pattern)) return { error: "rename_all needs pattern with {n}, such as trip-{n}" };
  const names = readdirSync(dir).filter((n) => !n.startsWith(".") && statSync(join(dir, n)).isFile()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!names.length) return { error: `no files in ${dir}` };
  const first = Number.isInteger(start) ? start : 1;
  return names.map((from, i) => ({ from, to: pattern.replaceAll("{n}", String(first + i)) + (keep_extension !== false ? extname(from) : "") }));
}

export async function runFiles(args = {}, { os = platform.name, run = exec, home } = {}) {
  const action = String(args.action ?? "").toLowerCase();
  if (!args.path && action !== "find" && action !== "move") return { text: "error: path is required" };
  // A document or a page of notes goes to files-more.js; only a PDF needs PDFKit below.
  if (isMore(action) && !(action === "read" && /\.pdf$/i.test(args.path))) return runMore(action, args, { run, home });

  if (action === "list") {
    let dir;
    try { dir = resolveHomePath(args.path, { ...(home && { home }), searchDesktop: true }); } catch (e) { return { text: `error: ${e.message}` }; }
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return { text: notThere("folder", dir, { home: home ?? homedir(), folders: true }) };
    const names = readdirSync(dir).filter((n) => !n.startsWith(".")).sort();
    const docs = names.filter((n) => /\.(?:txt|md|pdf|docx?|xlsx|pptx|rtf|csv|html?)$/i.test(n)).length;
    return { text: `ok: ${dir} (${inFolder(dir, names)}${names.some((n) => isFolder(join(dir, n))) ? "; folders end in /" : ""}):\n${names.map((n) => (isFolder(join(dir, n)) ? `${n}/` : n)).join("\n")}${docs > 1 ? `\n(read with path ${dir} gives the text of all ${docs} documents in one call)` : ""}` };
  }

  if (action === "rename" || action === "rename_all") {
    let dir;
    try { dir = resolveHomePath(args.path, { ...(home && { home }), searchDesktop: true }); } catch (e) { return { text: `error: ${e.message}` }; }
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return { text: notThere("folder", dir, { home: home ?? homedir(), folders: true }) };
    const all = action === "rename_all" ? patternPairs(dir, args) : null; // merged steps (merge.js): list and rename in one call
    if (all?.error) return { text: `error: ${all.error}` };
    const pairs = all ?? args.renames;
    if (!Array.isArray(pairs) || !pairs.length) return { text: "error: renames must be a non-empty array of {from, to}" };
    const fromSet = new Set(), toSet = new Set(), taken = new Set(); // the disk takes a.txt and A.txt for one name
    for (const p of pairs) {
      if (!validName(p?.from) || !validName(p?.to)) return { text: `error: invalid filename in rename pair ${JSON.stringify(p)}` };
      if (!existsSync(join(dir, p.from))) return { text: `error: source file not found: ${p.from}` };
      if (fromSet.has(p.from)) return { text: `error: duplicate source filename: ${p.from}` };
      if (taken.has(p.to.normalize().toLowerCase())) return { text: `error: duplicate target filename: ${p.to}` };
      fromSet.add(p.from);
      toSet.add(p.to);
      taken.add(p.to.normalize().toLowerCase());
    }
    for (const to of toSet) {
      if (!fromSet.has(to) && existsSync(join(dir, to))) return { text: `error: target file already exists: ${to}` };
    }
    // Two-phase rename via temporary names avoids collisions when swapping or shifting names.
    const tag = `.osd-tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const staged = [], owned = pairs.map((p) => isOwnFile(join(dir, p.from)));
    try {
      for (let i = 0; i < pairs.length; i++) {
        const tmp = `${tag}-${i}`;
        renameSync(join(dir, pairs[i].from), join(dir, tmp));
        staged.push({ tmp, to: pairs[i].to, from: pairs[i].from, own: owned[i] });
      }
      for (const s of staged) { renameSync(join(dir, s.tmp), join(dir, s.to)); movedOwn(s.own, join(dir, s.to)); }
    } catch (e) {
      for (const s of staged) {
        if (existsSync(join(dir, s.tmp))) try { renameSync(join(dir, s.tmp), join(dir, s.from)); } catch {}
      }
      return { text: `error: rename failed: ${e.message}` };
    }
    const summary = pairs.map((p) => `${p.from} -> ${p.to}`).join(", ");
    return { text: `ok: renamed ${pairs.length} file(s) in ${dir}: ${summary}`, renamed: pairs };
  }

  if (action === "read_pdf" || action === "read") {
    let target = null;
    try {
      const candidate = resolveHomePath(args.path, { ...(home && { home }), searchDesktop: true });
      if (existsSync(candidate)) target = candidate;
    } catch (e) {
      if (os !== "darwin") return { text: `error: ${e.message}` };
    }
    if (!target && os === "darwin") {
      const openPath = await findOpenPreviewPdf(args.path, run);
      if (openPath) {
        try { target = resolveHomePath(openPath, { ...(home && { home }) }); } catch (e) { return { text: `error: ${e.message}` }; }
      }
    }
    if (!target || !existsSync(target)) return { text: target && os === "darwin" ? await notAnywhere(target, { home: home ?? homedir(), run }) : `error: PDF file not found: ${args.path}` };
    if (os !== "darwin") return { text: `error: read_pdf is only supported on macOS; observe the PDF viewer window instead` };
    const p = await pdfText(target, { run });
    if (p.empty) return { text: `error: no words on the ${p.pages} pages of ${target}: look at it` };
    const text = p.pages > 1 ? p.pageTexts.join("\n---\n") : p.text;
    return { text: `ok: text of ${target}:\n${text.slice(0, 12000)}` };
  }

  return { text: "error: action must be list, find, read, rename, move or make_folder" };
}
