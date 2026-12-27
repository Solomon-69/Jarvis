// One PDF out of others, without an app: files joined in the order asked for, some pages of a file, pages turned, pictures as pages. In
// Preview it is a drag for every page. The originals stay as they are; only a PDF made by Jarvis itself is written anew ("swap those two").
import { existsSync, renameSync, statSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { jxa, resolveHomePath } from "./sh.js";

const TURN = { right: 90, left: 270, around: 180 }, PICTURE = /\.(?:jpe?g|png|heic|tiff?|gif|webp)$/i, MOST = 60;
const short = (p, home) => p.replace(home, "~");

/** "2-4, 7" of a file with n pages as [1, 2, 3, 6]; "last" and backwards ("3-1") are understood. */
export function pagesOf(asked, n) {
  if (asked == null || /^\s*(?:all)?\s*$/i.test(String(asked))) return Array.from({ length: n }, (_, i) => i);
  return String(asked).toLowerCase().split(/\s*(?:,|;|\band\b)\s*/).filter(Boolean).flatMap((part) => {
    const [a, b = a] = part.split(/\s*(?:-|–|to)\s*/).map((x) => (x === "last" ? n : x === "first" ? 1 : Number(x)));
    if (![a, b].every((x) => Number.isInteger(x) && x >= 1 && x <= n)) throw new Error(`there is no page “${part}”: the file has ${n}`);
    return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => (a <= b ? a + i : a - i) - 1);
  });
}

const SCRIPT = (parts, out) => `ObjC.import("PDFKit"); ObjC.import("AppKit");
  const url = (p) => $.NSURL.fileURLWithPath(p), parts = ${JSON.stringify(parts)}, book = $.PDFDocument.alloc.init, told = [], open = {};
  for (const p of parts) {
    if (p.picture) { const i = $.NSImage.alloc.initWithContentsOfFile(p.file); if (i.isNil()) throw new Error("not a picture: " + p.file); const g = $.PDFPage.alloc.initWithImage(i); g.rotation = p.turn; book.insertPageAtIndex(g, book.pageCount); continue; }
    const d = open[p.file] = open[p.file] || $.PDFDocument.alloc.initWithURL(url(p.file));
    if (d.isNil()) throw new Error("could not open " + p.file);
    if (d.isLocked) throw new Error("it is locked with a password: " + p.file);
    for (const n of p.count ? [] : p.pages) { const g = d.pageAtIndex(n).copy; g.rotation = (g.rotation + p.turn) % 360; book.insertPageAtIndex(g, book.pageCount); }
    if (p.count) told.push(Number(d.pageCount));
  }
  if (${JSON.stringify(out)} && !book.writeToURL(url(${JSON.stringify(out)}))) throw new Error("the new PDF could not be written");
  JSON.stringify({ told, pages: Number(book.pageCount) });`;

/** {files: ["a.pdf", {file, pages: "1-3", turn}], path?: their folder, to: the new file}. */
export async function pdf({ files, path, to }, { run, home }) {
  const list = (Array.isArray(files) ? files : []).map((f) => (typeof f === "string" ? { file: f } : f)).filter((f) => f?.file);
  if (!list.length) return { text: "error: pdf needs files: the PDFs or pictures in their order, each a name or {file, pages: \"2-4\", turn}" };
  if (list.length > MOST) return { text: `error: at most ${MOST} files at once` };
  const dir = path ? resolveHomePath(path, { home, searchDesktop: true }) : "";
  const parts = [];
  for (const f of list) {
    const at = [dir && !/^[~/]/.test(f.file) ? join(dir, f.file) : "", f.file].filter(Boolean).map((p) => { try { return resolveHomePath(extname(p) ? p : `${p}.pdf`, { home, searchDesktop: true }); } catch { return ""; } }).find((p) => p && existsSync(p) && !statSync(p).isDirectory());
    if (!at) return { text: `error: not found: ${f.file}` };
    if (!PICTURE.test(at) && !/\.pdf$/i.test(at)) return { text: `error: ${basename(at)} is neither a PDF nor a picture` };
    if (f.turn && !TURN[f.turn]) return { text: "error: turn is right, left or around" };
    parts.push({ file: at, picture: PICTURE.test(at), asked: f.pages, turn: TURN[f.turn] ?? 0 });
  }
  const name = String(to || `${basename(parts[0].file, extname(parts[0].file))} new`).replace(/\.pdf$/i, ""), beside = dir || dirname(parts[0].file);
  const out = resolveHomePath(`${/[/\\]/.test(name) ? name : join(beside, name)}.pdf`, { home });
  if (existsSync(out) && !isOwnFile(out)) return { text: `error: ${short(out, home)} is already there: use another name` };
  const docs = parts.filter((p) => !p.picture), { told } = docs.length ? JSON.parse(await jxa(SCRIPT(docs.map((p) => ({ ...p, count: true })), ""), 20_000, run)) : { told: [] };
  docs.forEach((p, i) => { p.pages = pagesOf(p.asked, told[i]); p.of = told[i]; });
  const half = join(dirname(out), `.${basename(out)}.half`), made = JSON.parse(await jxa(SCRIPT(parts, half), 60_000, run));
  renameSync(half, out);
  rememberWritten(out);
  const say = parts.map((p) => `${basename(p.file)}${p.picture || p.pages.length === p.of ? "" : ` (page${p.pages.length > 1 ? "s" : ""} ${p.pages.map((n) => n + 1).join(", ")} of ${p.of})`}${p.turn ? ", turned" : ""}`);
  return { text: `ok: made ${short(out, home)}, ${made.pages} page${made.pages === 1 ? "" : "s"} from ${parts.length} file${parts.length === 1 ? "" : "s"}, in this order: ${say.join("; ")}. The originals are as they were. To change it, call this again with the same “to”` };
}
