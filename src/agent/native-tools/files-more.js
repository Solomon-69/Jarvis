// More of the files tool: find files by words, read a document as text, make a folder and move files into one. Inside the home
// folder only (sh.js resolveHomePath); a move never replaces a file, and nothing here deletes.
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { notThere } from "../../rules/near-names.js";
import { notAnywhere } from "../../rules/not-there.js";
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { changeText } from "./change-text.js";
import { picture, zip } from "./files-make.js";
import { pdf } from "./files-pdf.js";
import { pageHtml, writePdf } from "./pdf-pages.js";
import { isPage, isRich, writeText } from "./rich-text.js";
import { OFFICE, officeText } from "./office-text.js";
import { pdfText } from "./pdf-text.js";
import { exec, resolveHomePath } from "./sh.js";
import { unpack } from "./unpack.js";

const MAX_CHARS = 12_000;
const TEXT = new Set([".txt", ".md", ".csv", ".json", ".log", ".html", ".xml", ".yaml", ".yml", ".tsv"]);
const RICH = new Set([".doc", ".docx", ".rtf", ".rtfd", ".odt", ".webarchive"]);
/** A text file as it was meant: also one from Windows ("Lübeck" in a CSV of Excel) or in UTF-16. */
export function textOf(file) {
  const b = readFileSync(file);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); }
}
const readable = (n) => [TEXT, RICH, OFFICE].some((k) => k.has(extname(n).toLowerCase()));
const wordsIn = async (file, run) => { const ext = extname(file).toLowerCase(); return OFFICE.has(ext) ? officeText(file) : RICH.has(ext) ? run("/usr/bin/textutil", ["-convert", "txt", "-stdout", file]) : textOf(file); };
const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);
const short = (p, home) => p.replace(home, "~");

/** Files whose name or text holds the words, the newest first (Spotlight). */
async function find({ query, path }, { run, home }) {
  if (!String(query ?? "").trim()) return { text: "error: query is required" };
  const dir = path ? resolveHomePath(path, { home, searchDesktop: true }) : home;
  const words = String(query).replace(/["\\*]/g, " ").trim().split(/\s+/);
  const q = words.map((w) => `(kMDItemFSName == "*${w}*"cd || kMDItemTextContent == "${w}*"cd)`).join(" && ");
  const look = async (what, at = dir) => (await run("/usr/bin/mdfind", ["-onlyin", at, what], { timeout: 10_000 })).split("\n").filter((f) => f && !f.includes("/Library/") && !f.includes("/node_modules/") && !f.includes("/.") && existsSync(f));
  let paths = await look(q);
  // "zephyr receipts": the folder Receipts inside Zephyr. No name holds both words, the path does.
  const parts = String(query).toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (!paths.length && parts.length > 1) paths = (await look(`kMDItemFSName == "*${parts.at(-1).replace(/["*\\]/g, "")}*"cd`)).filter((f) => parts.every((w) => f.toLowerCase().includes(w)));
  const files = paths.map((f) => ({ f, s: statSync(f) }))
    .sort((a, b) => b.s.mtimeMs - a.s.mtimeMs);
  if (!files.length) {
    // The same words were then looked for in the whole home folder, in two or three more steps of 1.5 s each (28 Dec 2026).
    const wider = dir === home ? [] : (await look(q, home)).slice(0, 5);
    return { text: `ok: no file matches “${query}”${dir === home ? "" : ` in ${short(dir, home)}`}, by name or text (Spotlight)${wider.length ? `. Elsewhere: ${wider.map((f) => short(f, home)).join(" | ")}` : dir === home ? "" : ", nor anywhere else in the home folder"}` };
  }
  return { text: `ok: ${files.length} found${files.length > 15 ? ", the newest 15 follow" : ""}\n${files.slice(0, 15).map(({ f, s }) => `${short(f, home)} (${s.isDirectory() ? "folder" : size(s.size)}, ${s.mtime.toLocaleDateString("en-CA")})`).join("\n")}` };
}

async function read({ path }, { run, home }) {
  const file = resolveHomePath(path, { home, searchDesktop: true });
  if (!existsSync(file)) return { text: await notAnywhere(file, { home, run }) };
  if (statSync(file).isDirectory()) return readFolder(file, { run, home });
  const ext = extname(file).toLowerCase();
  if (ext === ".pdf") {
    const p = await pdfText(file, { run });
    return { text: p.empty ? `error: no words on the ${p.pages} pages of ${short(file, home)}: look at it` : `ok: text of ${short(file, home)} (${p.pages} pages):\n${p.text.slice(0, MAX_CHARS)}${p.text.length > MAX_CHARS ? "\n… (cut)" : ""}` };
  }
  if (!readable(file)) return { text: `error: ${ext || "this kind of file"} cannot be read as text${ext === ".numbers" ? ": open it with open_app (app Numbers, file) and read it with numbers read_table" : ""}` };
  const text = await wordsIn(file, run);
  return { text: `ok: text of ${short(file, home)}:\n${text.slice(0, MAX_CHARS)}${text.length > MAX_CHARS ? "\n… (cut)" : ""}` };
}

const WEB = /\.html?$/i, NOTES = new Set([".txt", ".md", ".csv", ".tsv", ".log"]), APPEND_MAX = 20_000, WRITE_MAX = 60_000;
/** Lines at the end of a text file that is there already. What stands in it stays: this is not writing over (rules: replace). */
async function append({ path, text }, { home }) {
  const file = resolveHomePath(path, { home, searchDesktop: true });
  if (typeof text !== "string" || !text.trim() || text.length > APPEND_MAX) return { text: "error: append needs text, 20,000 characters at most" };
  if (!existsSync(file)) return { text: notThere("file", file, { home }) };
  if (!lstatSync(file).isFile() || basename(file).startsWith(".") || !NOTES.has(extname(file).toLowerCase())) return { text: "error: append works on plain text files only (.txt, .md, .csv, .tsv, .log)" };
  const before = readFileSync(file, "utf8");
  appendFileSync(file, `${before && !before.endsWith("\n") ? "\n" : ""}${text.replace(/\n*$/, "")}\n`);
  return { text: `ok: added to the end of ${short(file, home)}; it now ends with:\n${readFileSync(file, "utf8").trimEnd().split("\n").slice(-4).join("\n")}` };
}

/** A new text file with these words. One that Jarvis wrote itself is written again; anything else that is there stays. */
async function write({ path, text, ...more }, { home, run }) {
  if (/\.pdf$/i.test(path ?? "")) return writePdf({ path, text, ...more }, { home, run });
  const file = resolveHomePath(path, { home, searchDesktop: true });
  if (typeof text !== "string" || !text.trim() || text.length > WRITE_MAX) return { text: `error: write needs text, ${WRITE_MAX} characters at most` };
  if (basename(file).startsWith(".") || !(NOTES.has(extname(file).toLowerCase()) || WEB.test(file) || isRich(file))) return { text: "error: write makes text files (.txt, .md, .csv, .tsv, .log), Word files (.docx, .rtf), web pages (.html) and PDFs (.pdf)" };
  // A page of code under the name of a text file was the first step of a detour through textutil and Word: 68 s for one letter with red lines (28 Dec 2026).
  if (/\.txt$/i.test(file) && (/^\s*\{\\rtf/.test(text) || isPage(text))) return { text: 'error: that is code, not the words of a text file. Give write the ending the user wants (.docx, .pdf, .html) and plain text: # heading, | table |, **bold**, {red: words in red}; nothing has to be converted' };
  const again = existsSync(file);
  if (again && !isOwnFile(file)) return { text: `error: ${short(file, home)} is there already and is the user's: take another name` };
  if (!existsSync(dirname(file))) return { text: notThere("folder", dirname(file), { home, folders: true }) };
  if (isRich(file)) await writeText(file, `<html>${pageHtml(text)}</html>`, run);
  else writeFileSync(file, `${text.replace(/\n*$/, "")}\n`, again ? {} : { flag: "wx" });
  rememberWritten(file);
  return { text: `ok: ${again ? "wrote" : "made"} ${short(file, home)} (${text.split("\n").length} lines); it is saved and not open` };
}

const FOLDER_FILES = 60, SMALL_FILES = 500, AT_ONCE = 20, FOLDER_CHARS = 1500, FOLDER_MOST = 30_000;
/** Every document of a folder in one go: "go through the invoices" is one call and not one for each. */
async function readFolder(dir, { run, home }) {
  const names = readdirSync(dir).filter((n) => !n.startsWith(".") && !statSync(join(dir, n)).isDirectory()).sort();
  const can = names.filter((n) => readable(n) || /\.pdf$/i.test(n));
  if (!can.length) return { text: names.length ? `error: nothing in ${short(dir, home)} can be read as text: ${names.slice(0, 40).join(", ")}` : `ok: ${short(dir, home)} is empty` };
  // Hundreds of tiny texts (200 letters of a few lines) that fit into one answer together are all read, not only the first 60.
  const tiny = can.length > FOLDER_FILES && can.length <= SMALL_FILES && can.every((n) => TEXT.has(extname(n).toLowerCase())) && can.reduce((sum, n) => sum + statSync(join(dir, n)).size, 0) <= FOLDER_MOST;
  const take = can.slice(0, tiny ? SMALL_FILES : FOLDER_FILES), each = tiny ? FOLDER_MOST : Math.min(FOLDER_CHARS, Math.floor(FOLDER_MOST / take.length)), parts = []; // many short ones (30 invoices) whole, and never more than fits into one answer
  const one = async (n) => {
    const text = (/\.pdf$/i.test(n) ? (await pdfText(join(dir, n), { run, pages: 3 }).catch((e) => ({ text: `(not read: ${e.message.slice(0, 80)})` }))).text : await wordsIn(join(dir, n), run).catch((e) => `(not read: ${e.message.slice(0, 80)})`)).trim();
    const most = OFFICE.has(extname(n).toLowerCase()) ? 2 * each : each;
    return `## ${n}\n${text.slice(0, most)}${text.length > most ? "\n… (cut: read this file alone for the rest)" : ""}`;
  };
  for (let i = 0; i < take.length; i += AT_ONCE) parts.push(...await Promise.all(take.slice(i, i + AT_ONCE).map(one)));
  const rest = names.filter((n) => !take.includes(n));
  return { text: `ok: ${parts.length} documents of ${short(dir, home)}\n${parts.join("\n\n")}${rest.length ? `\n\nNot read: ${rest.slice(0, 40).join(", ")}` : ""}` };
}

async function makeFolder({ path }, { home }) {
  const dir = resolveHomePath(path, { home });
  if (existsSync(dir)) return { text: `ok: the folder ${short(dir, home)} was already there` };
  mkdirSync(dir, { recursive: true });
  return { text: `ok: made the folder ${short(dir, home)}` };
}

const wild = (p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");

/** Moves files out of folder `path` into folder `to` (made when missing): names, or patterns such as *.png. */
async function move({ path, to, names, zip: zipped }, { run, home }) {
  let list = Array.isArray(names) ? names : names ? [names] : [];
  // One file named in path itself: that file is moved.
  if (path && to && !list.length) { const one = resolveHomePath(path, { home, searchDesktop: true }); if (existsSync(one) && statSync(one).isFile()) { list = [basename(one)]; path = dirname(one); } }
  // Full paths in names say the folder themselves.
  if (!path && list.length && String(list[0]).includes("/")) path = String(list[0]).slice(0, String(list[0]).lastIndexOf("/"));
  if (!to || !path || !list.length) return { text: "error: move needs path (the folder the files are in, such as ~/Desktop), names and to" };
  const dir = resolveHomePath(path, { home, searchDesktop: true });
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return { text: notThere("folder", dir, { home, folders: true }) };
  const target = resolveHomePath(/^[~/]/.test(to) ? to : /^(?:Desktop|Documents|Downloads)\//i.test(to) ? join(home, to) : join(dir, to), { home });
  const here = readdirSync(dir).filter((n) => !n.startsWith("."));
  // "Roses/guide.pdf": a file in a folder below, named with its way there.
  const deep = (p) => String(p).includes("/") && !/^[~/]/.test(p) && !String(p).includes("..") && existsSync(join(dir, p)) && lstatSync(join(dir, p)).isFile();
  const pick = [...new Set(list.flatMap((p) => (deep(p) ? [String(p)] : here.filter((n) => wild(basename(String(p))).test(n)))))].filter((n) => join(dir, n) !== target);
  if (!pick.length) return { text: `error: nothing in ${short(dir, home)} matches ${list.join(", ")}` };
  const taken = pick.filter((n, i) => existsSync(join(target, basename(n))) || pick.findIndex((m) => basename(m) === basename(n)) !== i);
  if (taken.length) return { text: `error: already in ${short(target, home)}, or twice with the same name: ${taken.join(", ")}` };
  mkdirSync(target, { recursive: true });
  for (const n of pick) renameSync(join(dir, n), join(target, basename(n)));
  const done = `ok: moved ${pick.length} to ${short(target, home)}: ${pick.join(", ")}`;
  return { text: zipped ? `${done}\n${(await zip({ path: target }, { run, home })).text}` : done };
}

const ACTIONS = { find, read, make_folder: makeFolder, move, zip, picture, pdf, append, write, change: changeText, unzip: unpack };
export const isMore = (action) => Object.hasOwn(ACTIONS, action);

export async function runMore(action, args, { run = exec, home = homedir() } = {}) {
  try { return await ACTIONS[action](args, { run, home }); } catch (e) { return { text: `error: ${e.message}` }; }
}
