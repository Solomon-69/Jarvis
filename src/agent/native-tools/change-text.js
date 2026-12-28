// Words in a text file of the user's are changed where they stand: "write the name with a capital and the dates as 7 April" is one call, for one file or for many of a folder.
// Only when the person asked for a change in their own words, only the places that are named, and what stood there before can be put back.
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { heardText } from "../../rules/index.js";
import { notThere } from "../../rules/near-names.js";
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { changeAsked } from "./change-table.js";
import { resolveHomePath } from "./sh.js";
import { changeWord } from "./word-change.js";

const KINDS = new Set([".txt", ".md", ".csv", ".tsv", ".html", ".htm", ".docx"]), MOST = 1_000_000, WORD_MOST = 40_000_000, STILL_MS = 15 * 60_000;
const SAME = /\b(?:same|others?|rest|remaining|too|also|as well|even|odd|next (?:one|two|\d+)|all of them|each of them)\b/i, NOT = /\b(?:don['’]?t|do not|never|without)\b[^.!?]{0,30}\b(?:chang|edit|touch|modif|writ|alter)/i;
const before = new Map(); // path -> what stood in it before the last change
let askedAt = 0; // when a change was last asked for: "do the same for the other nine" goes on from it

/** The person's own words ask for a change, or go on from a change they asked for a moment ago. */
export function mayChange(said, now = Date.now()) {
  if (changeAsked(said)) { askedAt = now; return true; }
  return now - askedAt < STILL_MS && SAME.test(said) && !NOT.test(said);
}
const count = (text, part) => text.split(part).length - 1;

const isWord = (file) => extname(file).toLowerCase() === ".docx";
async function changeOne({ path, changes, undo }, { home, said = heardText(), now = Date.now() }) {
  const file = resolveHomePath(path, { home, searchDesktop: true }), name = file.replace(home, "~");
  if (!existsSync(file)) return { text: notThere("file", file, { home }) };
  if (!lstatSync(file).isFile() || basename(file).startsWith(".") || !KINDS.has(extname(file).toLowerCase()) || lstatSync(file).size > (isWord(file) ? WORD_MOST : MOST)) return { text: "error: change works on text files, web pages and Word files only (.txt, .md, .csv, .tsv, .html, .docx)" };
  if (undo) {
    if (!before.has(file) || !isOwnFile(file)) return { text: `error: ${name} was not changed by Jarvis just now, or somebody has changed it since` };
    writeFileSync(file, before.get(file)); before.delete(file); rememberWritten(file);
    return { text: `ok: ${name} is as it was before` };
  }
  if (!Array.isArray(changes) || !changes.length || changes.some((c) => typeof c?.from !== "string" || (typeof c.to !== "string" && !(c.from && (c.color ?? c.colour))))) return { text: 'error: changes is a list of {from: "the words that stand there", to: "the new words"}; from "" adds a last line; in a Word file color: "blue" colours them, without to they stay the same' };
  if (!isWord(file) && changes.some((c) => c.color ?? c.colour)) return { text: `error: only a Word file has colours, ${name} is plain; nothing was changed` };
  if (!isOwnFile(file) && !mayChange(said, now)) return { text: `error: ${name} is the user's, and they did not ask for a change in it: write a new file instead` };
  const old = readFileSync(file);
  if (isWord(file)) {
    const r = changeWord(old, changes); if (r.error) return { text: `error: ${name}: ${r.error}; nothing was changed` };
    writeFileSync(file, r.buf); before.set(file, old); rememberWritten(file);
    return { text: `ok: changed ${name}, its look stays (undo: true puts it back). It says now:\n${r.text.slice(0, 1500)}${r.text.length > 1500 ? "\n… (cut)" : ""}` };
  }
  let text; try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(old); } catch { return { text: `error: ${name} is not written in UTF-8, so changing it could spoil its letters: write a new file instead` }; }
  const line = text.includes("\r\n") ? "\r\n" : "\n", fit = (s) => s.replace(/\r?\n/g, line);
  for (const c of changes) {
    const from = fit(c.from), to = fit(c.to);
    if (!from) { text = `${text}${text && !text.endsWith(line) ? line : ""}${to.replace(/[\r\n]+$/, "")}${line}`; continue; }
    const n = count(text, from);
    if (!n) return { text: `error: “${c.from.slice(0, 80)}” does not stand in ${name}; nothing was changed. It says:\n${text.slice(0, 1500)}` };
    if (n > 1 && c.all !== true) return { text: `error: “${c.from.slice(0, 80)}” stands ${n} times in ${name}; nothing was changed. Give more of the words around it, or all: true` };
    text = text.split(from).join(to);
  }
  writeFileSync(file, text);
  if (readFileSync(file, "utf8") !== text) return { text: `error: ${name} was not written as wanted` };
  before.set(file, old); rememberWritten(file);
  return { text: `ok: changed ${name} (undo: true puts it back). It says now:\n${text.slice(0, 1500)}${text.length > 1500 ? "\n… (cut)" : ""}` };
}

/** One file (path, changes), or many of the folder `path`: files [{file, changes}] each with its own changes, names with the same changes for all. */
export async function changeText(args, more) {
  const own = (Array.isArray(args.files) ? args.files : []).map((f) => (typeof f === "string" ? { file: f } : f)), names = Array.isArray(args.names) ? args.names : [];
  const list = [...own, ...names.filter((n) => !own.some((f) => f?.file === n)).map((file) => ({ file }))];
  if (!list.length) return await changeOne(args, more);
  if (list.some((f) => typeof f?.file !== "string" || !f.file)) return { text: 'error: files is a list of {file: "its name in path", changes: [{from, to}]}' };
  const done = [], wrong = [];
  for (const { file, changes = [], undo = args.undo } of list) {
    const path = /^[~/]/.test(file) || !args.path ? file : join(args.path, file), all = undo ? undefined : [...changes, ...(args.changes ?? [])];
    const { text } = await changeOne({ path, changes: all, undo }, more);
    if (text.startsWith("ok")) done.push(undo ? file : `## ${file}\n${text.slice(text.indexOf("\n") + 1).slice(0, 400)}`); else wrong.push(`${file}: ${text}`);
  }
  const head = done.length ? `ok: ${undoWord(args)} ${done.length} of ${list.length} files` : `error: none of the ${list.length} files was changed`;
  return { text: [head, ...(wrong.length ? [`NOT changed:\n${wrong.join("\n").slice(0, 4000)}`] : []), ...(done.length ? [`${args.undo ? "As before" : "They say now"}:\n${done.join("\n").slice(0, 12_000)}`] : [])].join("\n") };
}
const undoWord = ({ undo }) => (undo ? "put back" : "changed");
