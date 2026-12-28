// A file whose name ends in .rtf, .docx, .doc or .odt has to be one: plain words saved under such a name cannot be opened ("The document could not be
// opened", thanks, 27 Dec 2026). macOS's own textutil writes and reads them; every other ending holds the words as they are.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const KINDS = { ".rtf": "rtf", ".docx": "docx", ".doc": "doc", ".odt": "odt" }, MS = 15_000;
export const isRich = (file) => Object.hasOwn(KINDS, extname(String(file)).toLowerCase());

/** A whole page written as HTML: for a page of TextEdit it is how it is to look, not words to be read as code (a table of opening hours stood there as
 * "<tr><td>", and putting it right took 30 s: c1, 28 Dec 2026). A file ending in .html keeps the code. */
export const isPage = (text) => /^\s*(?:<!doctype html\b|<(?:html|head|body|h[1-6]|table|p|div|ul|ol)\b)/i.test(String(text)) && /<\/(?:html|body|h[1-6]|table|p|div|ul|ol)>/i.test(String(text));
const BARE = '<style>body{font-family:Helvetica;font-size:12pt}h1{font-size:18pt}td,th{border:1px solid #999;padding:5px;text-align:left}</style>';
const whole = (raw) => { const html = /<style\b|\bstyle=|\bborder=/i.test(raw) ? raw : /<head\b[^>]*>/i.test(raw) ? raw.replace(/<head\b[^>]*>/i, (m) => m + BARE) : /<html\b[^>]*>/i.test(raw) ? raw.replace(/<html\b[^>]*>/i, (m) => m + BARE) : `<html>${BARE}<body>${raw}</body></html>`, t = /<html\b/i.test(html) ? html : `<html><body style="font-family: Helvetica; font-size: 12pt">${html}</body></html>`; return /<meta[^>]+charset/i.test(t) ? t : t.replace(/<html\b[^>]*>/i, (m) => `${m}<meta charset="utf-8">`); };

/** The words in a file, or null when it cannot be read. */
export async function textIn(file, run) {
  if (!existsSync(file)) return null;
  try {
    if (!isRich(file)) return readFileSync(file, "utf8");
    const r = await run("/usr/bin/textutil", ["-convert", "txt", "-encoding", "UTF-8", "-stdout", file], { timeout: MS });
    return String(r?.stdout ?? r ?? "");
  } catch { return null; }
}

export async function writeText(file, text, run) {
  if (!isRich(file)) return writeFileSync(file, text, "utf8");
  const dir = mkdtempSync(join(tmpdir(), "jarvis-text-")), page = isPage(text), plain = join(dir, page ? "text.html" : "text.txt");
  try {
    writeFileSync(plain, page ? whole(text) : text, "utf8");
    await run("/usr/bin/textutil", ["-convert", KINDS[extname(file).toLowerCase()], ...(page ? ["-format", "html"] : ["-font", "Helvetica", "-fontsize", "12"]), "-inputencoding", "UTF-8", plain, "-output", file], { timeout: MS });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
