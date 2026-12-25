// Numbers for a spreadsheet, written the way this Mac writes them. A model writes 240.00 and =ROUND(B2*1.2,1); where decimals have a comma
// (France, Germany, Brazil ...) a spreadsheet takes that for text, and a total over it is 0. Seen in Numbers on 26 Dec 2026.
import { jxa } from "../osa/pool.js";

let mark = null;

/** The decimal mark of the person's region: "." or ",". Asked once. */
export async function decimalMark(run = jxa) {
  if (process.platform !== "darwin") return ".";
  mark ??= Promise.resolve(run("ObjC.import('Foundation'); $.NSLocale.currentLocale.decimalSeparator.js"))
    .then((r) => (String(r).trim() === "," ? "," : "."), () => ".");
  return mark;
}

/** One cell: a number (also with a sign, a currency or a percent sign) or a formula in the region's own writing; any other text as it is. */
export function localCell(value, dot) {
  const s = String(value ?? "");
  if (dot === ".") return s;
  if (s.startsWith("=")) {
    // Text in quotes stays; between arguments stands a semicolon, since the comma is taken.
    return s.split(/("(?:[^"]|"")*")/).map((part, i) => (i % 2 ? part : part.replace(/,/g, ";").replace(/(\d)\.(\d)/g, `$1${dot}$2`))).join("");
  }
  const m = /^(\s*[-+]?\s*(?:[€$£¥]|[A-Z]{3})?\s*[-+]?)(\d{1,3}(?:,\d{3})+|\d+)\.(\d+)(\s*(?:[€$£¥%]|[A-Z]{3})?\s*)$/.exec(s);
  return m ? `${m[1]}${m[2].replace(/,/g, "")}${dot}${m[3]}${m[4]}` : s;
}

export const localRows = (rows, dot) => rows.map((r) => (Array.isArray(r) ? r.map((v) => localCell(v, dot)) : r));
