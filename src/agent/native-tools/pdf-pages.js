// A PDF written straight from words, without opening an app: a letter, a report, or the same letter for everybody in a list, each on a page of its own.
// Ten letters took more than two minutes through TextEdit and Pages, which set them on three pages (28 Dec 2026); here macOS's own text system lays them out.
import { existsSync, statSync } from "node:fs";
import { dirname, extname } from "node:path";
import { notThere } from "../../rules/near-names.js";
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { amount, rowsOf } from "./make-table.js";
import { coloured, fromMarks, isPage, unmarked } from "./rich-text.js";
import { exec, jxa, resolveHomePath } from "./sh.js";

const MOST = 300, STYLE = "<meta charset=\"utf-8\"><style>body{font-family:Helvetica;font-size:12pt}h1{font-size:20pt}h2{font-size:15pt}h3{font-size:13pt}td,th{border:1px solid #999;padding:5px;text-align:left}</style>";
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), low = (s) => String(s).trim().toLowerCase();
/** One page's words as HTML: # headings, - points, | tables |, **bold**, {red: words}; every line stays a line of its own, an empty line is a gap. */
export function pageHtml(text) {
  if (isPage(text)) return /<style\b|\bstyle=/i.test(text) ? `<meta charset="utf-8">${text}` : STYLE + text;
  const marked = fromMarks(text); if (marked !== text) return STYLE + marked;
  const line = (l) => { const h = /^(#{1,3})\s+(.+)$/.exec(l), p = /^\s*[-*•]\s+(.+)$/.exec(l), t = coloured(esc(h?.[2] ?? p?.[1] ?? l).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")); return h ? `<h${h[1].length}>${t}</h${h[1].length}>` : `<div>${p ? `•  ${t}` : t || "<br>"}</div>`; };
  return STYLE + String(text).split(/\r?\n/).map(line).join("");
}
/** "{amount:0.00}" is the amount with two decimals and a point, "{amount:0,00}" with a comma, "{name}" what stands there. */
function filled(text, row, heads) {
  return text.replace(/\{([^{}:]+)(?::(0[.,]0+))?\}/g, (all, name, shape) => {
    const k = heads.findIndex((h) => low(h) === low(name)); if (k < 0) throw new Error(`there is no column “${name}”, only ${heads.join(", ")}`);
    if (!shape) return String(row[k] ?? ""); const n = amount(row[k] ?? ""); if (n === null) throw new Error(`“${row[k]}” is no number`);
    const s = n.toFixed(shape.length - 2); return shape.includes(",") ? s.replace(".", ",") : s;
  });
}
const SCRIPT = (pages, out) => `ObjC.import("PDFKit"); ObjC.import("AppKit");
  const pages = ${JSON.stringify(pages)}, W = 595, H = 842, M = 64, book = $.PDFDocument.alloc.init, counts = [];
  for (const h of pages) {
    const words = $.NSAttributedString.alloc.initWithHTMLDocumentAttributes($(h).dataUsingEncoding($.NSUTF8StringEncoding), null), store = $.NSTextStorage.alloc.init, lm = $.NSLayoutManager.alloc.init;
    store.setAttributedString(words); store.addLayoutManager(lm); const total = Number(lm.numberOfGlyphs); let n = 0, done = 0;
    do {
      const c = $.NSTextContainer.alloc.initWithContainerSize($.NSMakeSize(W - 2 * M, H - 2 * M)); c.lineFragmentPadding = 0; lm.addTextContainer(c);
      const v = $.NSTextView.alloc.initWithFrameTextContainer($.NSMakeRect(0, 0, W, H), c); v.textContainerInset = $.NSMakeSize(M, M); v.verticallyResizable = false; v.drawsBackground = false;
      const r = lm.glyphRangeForTextContainer(c); done = Number(r.location) + Number(r.length); if (n && !Number(r.length)) break;
      book.insertPageAtIndex($.PDFDocument.alloc.initWithData(v.dataWithPDFInsideRect($.NSMakeRect(0, 0, W, H))).pageAtIndex(0), book.pageCount); n++;
    } while (done < total && n < 200);
    counts.push(n);
  }
  if (!book.writeToFile(${JSON.stringify(out)})) throw new Error("the PDF could not be written"); JSON.stringify(counts)`;

/** files write with a name ending in .pdf. text: one document; pages: each begins a new page; each: a list file, whose lines fill the {blanks} of text. */
export async function writePdf({ path, text, pages, each, only, without }, { run = exec, home }) {
  const file = resolveHomePath(path, { home, searchDesktop: true }), again = existsSync(file);
  if (extname(file).toLowerCase() !== ".pdf") return { text: "error: the name has to end in .pdf" };
  if (again && !isOwnFile(file)) return { text: `error: ${file.replace(home, "~")} is there already and is the user's: take another name` };
  if (!existsSync(dirname(file)) || !statSync(dirname(file)).isDirectory()) return { text: notThere("folder", dirname(file), { home, folders: true }) };
  let list = Array.isArray(pages) && pages.length ? pages.map(String) : typeof text === "string" && text.trim() ? [text] : null, said = "";
  if (!list) return { text: 'error: a PDF needs text, or pages: ["words of page 1", …], or text with {blanks} and each: the list file' };
  if (each) {
    const from = resolveHomePath(each, { home, searchDesktop: true }); if (!existsSync(from)) return { text: notThere("file", from, { home }) };
    const { heads, rows, left } = rowsOf(from, { only, without }); if (!rows.length) return { text: "error: no line of the list is left" };
    const one = list.join("\n"); list = rows.map((r) => filled(one, r, heads)); said = `, one for each of ${rows.length} lines${left ? ` (${left} left out)` : ""}: ${rows.map((r) => r[0]).slice(0, 60).join(", ")}. The first says:\n${list[0].slice(0, 600)}`;
  } else if (/\{\w[^{}]*\}/.test(unmarked(list.join("")))) said = ". Careful: it still has {blanks} in it, which only `each` fills";
  if (list.length > MOST) return { text: `error: at most ${MOST} pages at once` };
  const counts = JSON.parse(await jxa(SCRIPT(list.map(pageHtml), file), 60_000, run)); rememberWritten(file);
  const long = counts.map((n, i) => (n > 1 ? `${i + 1} (${n} pages)` : null)).filter(Boolean);
  return { text: `ok: ${again ? "wrote" : "made"} ${file.replace(home, "~")}, ${counts.reduce((a, b) => a + b, 0)} pages${list.length > 1 && long.length ? `; longer than one page: ${long.slice(0, 10).join(", ")}` : ""}${said}\nIt is saved and not open` };
}
