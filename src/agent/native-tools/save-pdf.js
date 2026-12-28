// "Save the letter as a PDF called Rent on my desktop": the document is found by its name or is the one in front, the app's own command makes the PDF,
// the save panel is filled in the usual way (fast/steps.js), and the file on the disk is looked at. Apps without a known command, a folder that is not
// there, a name that is taken and everything unclear are errors, most of them before anything was pressed: Claude goes on from there.
import { existsSync, openSync, readdirSync, readSync, closeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { fastStep, partsOf, waitFor } from "../../fast/steps.js";
import { replaceAsked } from "../../rules/index.js";
import { titled } from "../../rules/file-names.js";
import { isOwnFile } from "../../rules/own-files.js";
import { bringForward, called, frontWindow, onScreen, openNames, short, thing, Unclear } from "../desk/find.js";
import { setSubject, subject } from "../subject.js";
import { isBrowser } from "../weblink.js";
import { fits } from "../which/pick.js";
import { exec, osascript } from "./sh.js";
import { clearName } from "./close-all.js";

const AS_PDF = [["File", "Export as PDF…"], ["File", "Export as", "PDF…"]], TO_PDF = [["File", "Export To", "PDF…"]];
const NOTES_PDF = [...TO_PDF, ...AS_PDF]; // Notes of macOS 27 says "Export To", the one before "Export as"
const APPS = { "com.apple.textedit": AS_PDF, "com.apple.preview": AS_PDF, "com.apple.safari": AS_PDF, "com.apple.notes": NOTES_PDF, "com.apple.mail": AS_PDF, "com.apple.iwork.pages": TO_PDF, "com.apple.iwork.numbers": TO_PDF, "com.apple.iwork.keynote": TO_PDF, "com.apple.pages": TO_PDF, "com.apple.numbers": TO_PDF, "com.apple.keynote": TO_PDF }; // the newest ones have shorter names (meter, 27 Dec 2026)
/** Editors in the browser: a print of their page is not the document. */
const EDITOR = /(?:^|\.)(?:google\.com|office\.com|live\.com|sharepoint\.com|microsoft\.com|icloud\.com|canva\.com|figma\.com|notion\.so|onshape\.com|overleaf\.com|dropbox\.com)$/i;
const PAPER = "(?:page|letter|note|document|doc|file|table|text|list|sheet|paper|one)\\b";
/** A bare "it": what was made last, perhaps in another app. "That page" is the page in front, unless a browser is there (lakes, 27 Dec 2026: held up by an app opened long before). */
const IT = new RegExp(`\\b(?:it|that)\\b(?! ${PAPER}).*\\bpdf\\b|\\bpdf (?:of|from|out of) (?:it|that)\\b(?! ${PAPER})`, "i"), THAT = new RegExp(`\\bthat ${PAPER}`, "i");
const NAME = /^saveAsNameTextField$/i, CANCEL = /^CancelButton$/i, ON = /^(?:save|next|continue|export)(?:…|\.\.\.)?$/i, PANEL_MS = 4000;
/** A window that shows a PDF already: "save the page Prices as a PDF" means the page, not the PDF of it that is open beside it (28 Dec 2026). */
const PDF_SHOWN = /\.pdf\b/i;
const low = (s) => String(s ?? "").toLowerCase(), wayOf = (w) => APPS[low(w.bundle)];
const isDir = (dir) => { try { return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name); } catch { return []; } };

/** The folder that was said, as a path that is there. */
export function folderOf(folder, home = homedir()) {
  const at = (p) => String(p).replace(/^~/, home);
  if (!folder) return at("~/Documents");
  if (typeof folder === "string") return at(folder);
  const hits = (folder.in ? [folder.in] : ["~", "~/Desktop", "~/Documents", "~/Downloads"]).flatMap((p) => isDir(at(p)).filter((d) => fits(folder.named, d) === 2).map((d) => join(at(p), d)));
  if (hits.length !== 1) throw new Unclear(hits.length ? `${hits.length} folders are called ${folder.named}` : `there is no folder ${folder.named}`);
  return hits[0];
}
/** The file's name: the one that was said, else the document's own, with a number when that is taken. */
function fileFor(name, w, dir) {
  const clean = (s) => String(s).replace(/[/:\\]/g, "-").replace(/^\.+/, "").trim(), taken = (f) => existsSync(join(dir, f)) && !replaceAsked();
  if (name) {
    const file = `${titled(clean(name).replace(/\.pdf$/i, ""))}.pdf`;
    if (taken(file) && !isOwnFile(join(dir, file))) throw new Unclear(`${file} is in ${basename(dir)} already: nothing was saved over it`);
    return file;
  }
  const own = clean(short(w.title)), base = !own || /^untitled(?: \d+)?$/i.test(own) ? clearName(w.app, dir) : own;
  for (let i = 1; ; i++) { const file = `${base}${i > 1 ? ` ${i}` : ""}.pdf`; if (!taken(file)) return file; }
}
/** The window of Notes is called "Notes" or by its folder; the PDF of a note has the note's own name (bridges, 27 Dec 2026: "Notes.pdf"). */
const noteTitle = (run) => osascript('tell application "Notes" to get name of (item 1 of (get selection))', 4000, run).then((t) => t.trim().slice(0, 80), () => "");
const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ""; } };
const isPdf = (path) => { try { const f = openSync(path, "r"), b = Buffer.alloc(5); try { readSync(f, b, 0, 5, 0); } finally { closeSync(f); } return b.toString() === "%PDF-"; } catch { return false; } };

/** Chooses the app's command and waits for the panel with the name in it. */
async function panel(engine, app, ways, signal) {
  const { x } = engine, open = (els) => els.find((e) => NAME.test(e.id)), next = (els) => els.find((e) => e.role === "button" && ON.test(e.name) && !e.states?.includes("disabled"));
  if (open(partsOf(await x.ax(app)))) throw new Unclear("a save panel is open already");
  let chose = false, why = "";
  for (const menu of ways) { try { await fastStep(engine, app, { menu }, { signal, on: async () => {} }); chose = true; break; } catch (e) { if (signal?.aborted) throw e; why = e.message; } }
  if (!chose) throw new Unclear(why);
  if (ways === TO_PDF) { // a box with choices for the PDF comes first
    const box = await waitFor(x, app, (els) => (open(els) ? { there: true } : next(els)), PANEL_MS, signal);
    if (box && !box.hit.there) await x.click(app, box.hit.n);
  }
  if (!(await waitFor(x, app, open, PANEL_MS, signal))) throw new Unclear("no save panel came up");
}

export async function runSavePdf({ doc, name, folder } = {}, { rt, signal, agent } = {}, { home = homedir(), toFront = bringForward, run = exec } = {}) {
  const x = rt?.executor, engine = rt?.engine;
  if (typeof x?.op !== "function" || typeof engine?.x?.menu !== "function") return { text: "error: Jarvis's helper is not running" };
  let began = null;
  try {
    const dir = folderOf(folder, home), seen = await onScreen(x), front = await frontWindow(x, seen).catch(() => null), papers = seen.list.filter(wayOf), from = doc && !/\.pdf$/i.test(doc) && papers.some((p) => !PDF_SHOWN.test(p.title) && fits(doc, short(p.title))) ? papers.filter((p) => !PDF_SHOWN.test(p.title)) : papers, w = doc ? called(doc, from) ?? thing(doc, from, front) : front;
    if (!w) throw new Unclear(doc ? `no document on the screen is called “${doc}”; front first there are ${openNames(papers)} (a page that was never saved changes its name with its words): take one of them, never guess` : "the window in front is not known");
    if (!wayOf(w)) throw new Unclear(`${w.app} has no fixed way to a PDF`);
    const last = subject("app"), words = String([agent?.said].flat().at(-1) ?? "");
    if (!doc && last && (IT.test(words) || (THAT.test(words) && isBrowser(w.app))) && !fits(last, w.app)) throw new Unclear(`“it” may be what was made in ${last}`);
    if (isBrowser(w.app)) { const host = hostOf((await engine.x.page?.(w.bundle).catch(() => null))?.url); if (!host || EDITOR.test(host)) throw new Unclear("a document in the browser is exported by its own menu"); }
    const file = fileFor(name, !name && low(w.bundle) === "com.apple.notes" && /^(?:|notes?)$/i.test(doc ?? "") ? { ...w, title: (await noteTitle(run)) || w.title } : w, dir);
    if (w.bundle !== seen.front) await toFront(w.app);
    if (w.id !== (await x.op("window", { app: w.bundle }, 2000)).windowId) await x.op("place", { app: w.bundle, window: w.id, place: "front" }, 4000);
    if (w.id !== (await x.op("window", { app: w.bundle }, 2000)).windowId) throw new Unclear(`“${short(w.title)}” did not come to the front`);
    signal?.throwIfAborted?.();
    began = w.bundle;
    await panel(engine, w.bundle, wayOf(w), signal);
    await fastStep(engine, w.bundle, { save: { name: file, folder: dir } }, { signal, on: async () => {} });
    const at = join(dir, file);
    if (!isPdf(at)) throw new Error(`${file} was saved, but it is not a PDF`);
    began = null; setSubject({ file: at });
    return { app: w.app, text: `ok: Saved as ${file} ${dir === join(home, "Desktop") ? "on the desktop" : `in ${basename(dir)}`}.` };
  } catch (e) {
    if (began) { const no = partsOf(await engine.x.ax(began).catch(() => "")).find((p) => CANCEL.test(p.id)); if (no) await engine.x.click(began, no.n).catch(() => {}); } // no panel is left behind
    return { text: `error: ${e.message}` };
  }
}
