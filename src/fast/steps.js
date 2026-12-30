// The steps the fast path adds to an act: a menu command by its path, typing into a named field, and the fixed routines for the Mac's
// own save and choose-file panels, which need no thinking (the panels name their parts the same way in every app and language).
import { APPLE_PAGES, fullMenu, goFull } from "./own-keys.js";
import { oneForm, titled } from "../rules/file-names.js";
import { passages } from "./passages.js";
import { isSlider, setSlider } from "./slider.js";
import { already } from "./already.js";
import { watch, when } from "./watch.js";
import { each } from "./each.js"; import { playNumber } from "./games/number.js"; import { playPattern } from "./games/pattern.js"; import { goalOf } from "./games/goal.js"; import { played } from "./games/last.js";
import { Eyes } from "./eyes.js";
import { existsSync, renameSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { replaceAsked, saidWords } from "../rules/index.js";
import { SAID_PLAY } from "../rules/words.js";
import { isOwnFile, rememberWritten } from "../rules/own-files.js";
import { findRows, readLine, slimRows } from "./slim.js";

import { HELD_STEPS, heldStep } from "./held.js";

export const FAST_STEPS = [...HELD_STEPS, "menu", "save", "choose", "into", "keys", "read", "follow", "watch", "when", "each", "play"];
const PANEL_MS = 5000;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const full = (p) => String(p).replace(/^~(?=\/|$)/, homedir());

export const menuPath = (v) => (Array.isArray(v) ? v : String(v).split(/\s*(?:>|›|→|\|)\s*/)).map((s) => String(s).trim()).filter(Boolean);
export const isFastStep = (step) => FAST_STEPS.some((k) => k in step);

export const partsOf = (tree) => String(tree).split("\n").map(readLine).filter(Boolean);
const byId = (els, re) => els.find((e) => re.test(e.id));
const parts = partsOf;
export async function waitFor(x, app, test, ms = PANEL_MS, signal) {
  for (const end = Date.now() + ms; ; ) {
    if (signal?.aborted) throw signal.reason ?? new Error("aborted");
    const els = parts(await x.ax(app).catch(() => ""));
    const hit = test(els);
    if (hit) return { els, hit };
    if (Date.now() > end) return null;
    await pause(60);
  }
}

/** Replaces what is in a field. */
async function fill(engine, app, n, text, signal) {
  await engine.x.click(app, n);
  await engine.x.key(app, "cmd+a");
  await engine.typeText(app, text, signal);
}

/** Goes to `path` in an open panel, by the panel's own "go to folder" box. */
async function goTo(engine, app, path, signal) {
  const { x } = engine;
  const fields = (els) => els.filter((e) => /field|combo/.test(e.role)).length;
  // Pages, Numbers and Keynote show a small panel first, which has no box for a folder.
  const more = parts(await x.ax(app)).find((e) => MORE.test(e.name));
  if (more) { await x.click(app, more.n); await waitFor(x, app, (els) => !els.some((e) => MORE.test(e.name)), 1500, signal); }
  const before = fields(parts(await x.ax(app)));
  await x.key(app, "cmd+shift+g");
  const there = (els) => byId(els, /^PathTextField$/i) ?? (fields(els) > before && els.filter((e) => /field|combo/.test(e.role)).at(-1));
  let box = await waitFor(x, app, there, 1200, signal);
  if (!box) { // the panel did not have the keys yet (Preview's own Export panel): give them to its name field and ask again
    const name = byId(parts(await x.ax(app)), NAME);
    if (name) { await x.click(app, name.n); await x.key(app, "cmd+shift+g"); box = await waitFor(x, app, there, 2500, signal); }
  }
  if (!box) throw new Error("the panel did not show its box for a folder");
  await fill(engine, app, box.hit.n, path, signal);
  await x.key(app, "Return");
  await waitFor(x, app, (els) => !byId(els, /^PathTextField$/i) && fields(els) <= before, 2500, signal);
}

const MORE = /^(?:show more options|afficher plus d.options|mostrar más opciones)$/i;
const REPLACE = /^(?:replace|remplacer|reemplazar)$/i;
const NAME = /^saveAsNameTextField$/i, OK = /^OKButton$/i, CANCEL = /^CancelButton$/i;

/** A save panel is wider than half a screen: macOS pushes a window that stands at the edge aside for it and leaves it there, so two letters side by side
 * overlapped after their export (invite, 27 Dec 2026). Where the window stood is noted before the panel comes, and it goes back afterwards. */
const stood = new WeakMap(), OPENS_PANEL = /(?:…|\.\.\.)$|^(?:save|export|duplicate)\b/i, MOVED = 5;
const frameOf = async (x, app) => (typeof x.op === "function" ? x.op("window", { app }, 800).catch(() => null) : null);
const noteFrame = async (engine, app) => { const w = await frameOf(engine.x, app); if (w?.windowId) stood.set(engine, { app, ...w }); else stood.delete(engine); };
async function putBack({ x }, was, app) {
  const now = was?.app === app && await frameOf(x, app);
  if (!now || now.windowId !== was.windowId || Math.abs(now.width - was.width) > 2 || Math.abs(now.height - was.height) > 2) return;
  if (Math.abs(now.x - was.x) > MOVED || Math.abs(now.y - was.y) > MOVED) await x.op("place", { app, window: was.windowId, place: "at", x: was.x, y: was.y }, 2000).catch(() => {});
}

async function save(engine, app, { name: said, folder } = {}, signal) {
  const { x } = engine, name = said && titled(said);
  if (!name) throw new Error('save needs {name, folder?}, for example {save: {name: "Letter.txt", folder: "~/Desktop"}}');
  const dir = folder ? full(folder) : null;
  if (dir && !existsSync(dir)) throw new Error(`there is no folder ${folder}: make it with files first`);
  const asked = replaceAsked(), own = dir && !asked && isOwnFile(join(dir, name)), over = asked || own; // "replace the old one": the person's own words are the yes; and a file Jarvis made itself, as it made it
  if (dir && existsSync(join(dir, name)) && !over) throw new Error(`${name} is already in ${folder}: nothing was saved over it; use another name`);
  const open = (els) => byId(els, NAME);
  let panel = await waitFor(x, app, open, 0, signal);
  if (!panel) { await noteFrame(engine, app); await x.key(app, "cmd+s"); panel = await waitFor(x, app, open, PANEL_MS, signal); }
  if (!panel) throw new Error("no save panel came up: the document may already have a file of its own (then it is saved now), or use a menu step such as File > Save As…");
  const t0 = Date.now();
  if (dir) await goTo(engine, app, dir, signal);
  const field = await waitFor(x, app, open, 1500, signal);
  await fill(engine, app, field.hit.n, name, signal);
  const button = await waitFor(x, app, (els) => byId(els, OK) ?? els.find((e) => e.role === "button" && /^(?:save|enregistrer|guardar|sichern)$/i.test(e.name)), 1500, signal);
  // Its own file goes aside first, so nothing asks whether to replace it (that question is only answered on the user's words, and the panel stayed open: invite, 27 Dec 2026).
  const at0 = own ? join(dir, name) : null, aside = own ? join(dir, `.${name}.before`) : null;
  if (own) renameSync(at0, aside);
  try { return await pressed(); } finally { if (own && existsSync(aside)) { if (existsSync(at0)) rmSync(aside, { force: true }); else renameSync(aside, at0); } } // saved under another ending, or not at all: the old one stays

  async function pressed() {
  await x.click(app, button.hit.n);
  const asks = (els) => els.find((e) => e.role === "button" && REPLACE.test(e.name));
  let gone = await waitFor(x, app, (els) => !open(els) || (over && asks(els)), PANEL_MS, signal);
  const yes = gone && asks(parts(await x.ax(app)));
  if (over && yes) { await x.click(app, yes.n); gone = await waitFor(x, app, (els) => !open(els) && !asks(els), PANEL_MS, signal); }
  if (!gone) throw new Error("the save panel is still open: it may be asking something; observe it");
  await putBack(engine, stood.get(engine), app);
  if (!dir) return `saved as ${name} in the folder the panel showed`;
  // The app may add its own ending; what counts is the file on the disk.
  const at = await fileCame(dir, name, t0);
  if (!at) throw new Error(`the panel closed, but ${name} is not in ${folder}: look before saving again`);
  rememberWritten(at);
  return `saved, the file is there: ${at}`;
  }
}

// The panel of Numbers kept the folder it had: the PDF came into Documents instead of the folder that was named, and finding and moving it took 9 s (meter, 27 Dec 2026).
const USUAL = ["Documents", "Desktop"].map((d) => join(homedir(), d)), ELSEWHERE_AFTER = 8;
/** The very name, or with the ending the app put behind it. "Report.zip" is not "Report.pdf". */
export const sameSaved = (there, asked) => there === asked || (there.startsWith(`${asked}.`) && /^\.(?:pdf|rtfd?|txt|docx?|pages|numbers|key|xlsx?|pptx?|csv|html?|png|jpe?g|tiff?|heic|webarchive|epub)$/i.test(there.slice(asked.length)));
async function fileCame(dir, name, since) {
  const { readdirSync } = await import("node:fs");
  const whole = oneForm(name), stem = extname(whole) ? basename(whole, extname(whole)) : whole;
  for (let i = 0; i < 50; i++) {
    const hit = readdirSync(dir).find((f) => (oneForm(f) === whole || oneForm(basename(f, extname(f))) === stem) && statSync(join(dir, f)).mtimeMs >= since - 1500);
    if (hit) return join(dir, hit);
    for (const d of i >= ELSEWHERE_AFTER ? USUAL.filter((u) => u !== dir && existsSync(u)) : []) {
      const f = readdirSync(d).find((n) => sameSaved(oneForm(n), whole) && statSync(join(d, n)).birthtimeMs >= since); // born since the panel was filled in: this very file
      if (f && !existsSync(join(dir, f))) { renameSync(join(d, f), join(dir, f)); return join(dir, f); }
    }
    await pause(60);
  }
  return null;
}

/** An open or upload panel: goes to the file and takes it. */
export async function choose(engine, app, path, signal) {
  const { x } = engine, file = full(path);
  if (!existsSync(file)) throw new Error(`there is no file ${path}`);
  // The app may have opened the file by itself meanwhile (Numbers shows its Open window first): its window then has the file's name.
  const stem = basename(file, extname(file)).toLowerCase();
  const open = (els) => els.find((e) => /window/.test(e.role) && [stem, basename(file).toLowerCase()].includes(String(e.name).trim().toLowerCase()));
  const panel = await waitFor(x, app, (els) => byId(els, OK) ?? byId(els, CANCEL) ?? open(els), PANEL_MS, signal);
  if (panel && /window/.test(panel.hit.role)) return `${basename(file)} is open already`;
  if (!panel) throw new Error("no panel to choose a file in is open: press what opens it first");
  await goTo(engine, app, file, signal);
  const ok = await waitFor(x, app, (els) => { const b = byId(els, OK); return b && !b.states.includes("disabled") ? b : null; }, 2500, signal);
  if (!ok) throw new Error(`the panel does not take ${basename(file)}: it may want another kind of file`);
  await x.click(app, ok.hit.n);
  if (!(await waitFor(x, app, (els) => !byId(els, OK), PANEL_MS, signal))) throw new Error("the panel is still open: observe it");
  return `chose ${basename(file)} from ${dirname(file)}`;
}

const PAD = /^pad:(\d+)$/, MAX_KEYS = 60, SEEK_MS = 50, FOCUS_KEY = /(?:^|\+)(?:return|enter|kp_enter|space|backspace|delete|forward_?delete)$/i;
/** "shift+2 pad:4000 i" -> the keys one by one; pad: types digits on the number pad and Enter, which sets the time in a film editor. */
export const keyRun = (v) => String(v).trim().split(/\s+/).filter(Boolean).flatMap((k) => { const d = PAD.exec(k); return d ? [...d[1]].map((n) => `kp_${n}`).concat("kp_enter") : [k]; });
async function keys(x, app, v, signal) {
  const all = keyRun(v);
  if (!all.length || all.length > MAX_KEYS) throw new Error(`keys takes 1 to ${MAX_KEYS} keys with spaces between them, for example "shift+3 pad:500 cmd+k"`);
  // Return and Space press what has the focus, which the keys before may have moved: each starts a row of its own, checked again.
  // A time typed on the number pad moves a playhead, which needs a moment: a mark set at once lands where it was before (Premiere Pro).
  const rows = all.reduce((r, k) => { if (!r.length || FOCUS_KEY.test(k) || r.at(-1).at(-1) === "kp_enter") r.push([]); r.at(-1).push(k); return r; }, []);
  let done = 0;
  for (const row of rows) {
    if (signal?.aborted) throw new Error(`interrupted after ${done} of ${all.length} keys`);
    if (x.keys && row.length > 1) await x.keys(app, row);
    else for (const k of row) await x.key(app, k);
    done += row.length;
    if (row.at(-1) === "kp_enter" && done < all.length) await pause(SEEK_MS);
  }
  return `pressed ${all.length} keys`;
}

const OFF_MS = 1500, AGAIN_MS = 150;
/** A command is off for a moment after a box closed or a file came in (Premiere Pro): tried again for a while. */
async function menuOnceOn(x, app, path, signal) {
  for (const end = Date.now() + OFF_MS; ; await pause(AGAIN_MS)) {
    try { return await x.menu(app, path); } catch (e) { if (signal?.aborted || Date.now() > end || !/is switched off now/.test(e.message)) throw e; }
  }
}

const READ_MS = 4000, READ_MAX = 1500, SETTLED_MS = 450;
/** The rows of the window with these words, as soon as one is there: several pages can be opened and read in one act. Words that are not there
 * are not waited for once the page has loaded and stays as it is (4.2 s for each page without them, 27 Dec 2026). */
async function read(x, app, words, signal) {
  const want = String(words).toLowerCase().split("|").map((w) => w.trim()).filter(Boolean);
  if (!want.length) throw new Error('read needs words, for example {read: "Height|First ascent"}');
  let last = null, since = 0;
  for (const end = Date.now() + READ_MS; ; await pause(90)) {
    if (signal?.aborted) throw signal.reason ?? new Error("aborted");
    const tree = await x.ax(app).catch(() => ""), there = tree.toLowerCase();
    if (there !== last) { last = there; since = Date.now(); }
    const seen = want.some((w) => there.includes(w)), loaded = !seen && (await x.page?.(app).catch(() => null))?.loaded === true;
    const below = loaded && x.pageText ? passages(await x.pageText(app), want, READ_MAX) : ""; // the tree ends before a long page does
    if (below) return `read: (further down on the page) ${below}`;
    if (seen || (loaded && there && Date.now() - since >= SETTLED_MS) || Date.now() > end) return `read: ${findRows(slimRows(tree), words, READ_MAX, { value: true })}`;
  }
}

const MOST_FOLLOWED = 5000, MOST_ALIKE = 200, GONE_MS = 1500, PAUSE_MS = 4000, PART_MS = 1000, FOLLOW_MS = 10 * 60_000, SURE = 3;
const HITTING = /\b(?:aim|aiming|targets?|trainer|reflex|reaction|whack|moles?|bubbles?|balloons?|dots?|circles?|balls?|cibles?|dianas?|blancos?)\b/i;
const COUNTS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const TENS = { 30: "thirty", 40: "forty", 50: "fifty", 60: "sixty", 70: "seventy", 80: "eighty", 90: "ninety", 100: "hundred" };
/** Does the user want targets hit? The words of the user alone, never those of a page. */
const isHitting = (said) => said.some((w) => HITTING.test(w) || SAID_PLAY.test(w));
/** A number the user named themselves. One that the AI guessed ("times: 15" for "do the aim trainer") ended the row in the middle of the game: 45 rows, 27 to 29 Dec 2026. */
const named = (n, said) => said.some((w) => new RegExp(`\\b(?:${[n, COUNTS[n], TENS[n]].filter((v) => v !== undefined).join("|")})\\b`, "i").test(w));

/** Presses a thing, and again wherever the same thing is after that: a target that jumps away, or one box like the other. Nothing is asked in between.
 * In a game it goes on for as long as targets come, however many and wherever they are, also after a pause. */
async function follow(x, app, step, { signal, target, on }) {
  if (typeof x.like !== "function") throw new Error("follow is not available here: click each one");
  let at = await target(step.follow);
  if (!Array.isArray(at)) throw new Error("follow needs a point of the last picture, for example {follow: [410, 300]}");
  const said = saidWords(), game = isHitting(said), asked = Number(step.times) || 0;
  const times = game && !(asked && named(asked, said)) ? MOST_FOLLOWED : Math.min(Math.max(1, asked || MOST_ALIKE), MOST_FOLLOWED);
  const eyes = new Eyes(x, app, signal), end = Date.now() + FOLLOW_MS;
  at = await x.like(app, at, { game }) ?? at;
  let seen;
  for (let n = 1; ; n++) {
    const done = `${n} presses`;
    await eyes.press(at, on, null, `${n - 1} presses`, seen);
    if (n >= times || Date.now() > end) return `pressed it ${n} times`;
    let next;
    for (let left = game && n >= SURE ? PAUSE_MS : GONE_MS; left > 0 && !next?.at && !next?.over; left -= PART_MS) { next = await x.likeNext(app, at, Math.min(left, PART_MS)); eyes.check(done); }
    if (!next?.at) return `pressed it ${n} times, then ${next?.over ? "another page was there" : "nothing that looks like it was there any more"}`;
    at = next.at;
    seen = next.new ? false : undefined; // something that looks new is pressed the full way, with all checks
  }
}

/** In Apple's writing apps the size box of the bar does not always take the click; cmd+a and the number then replaced the whole page (30 Dec 2026).
 *  So: the cursor must have left the page when a box was clicked. */
async function tookClick(x, app) {
  if (!APPLE_PAGES.test(String(app ?? "")) || typeof x.typeTarget !== "function") return;
  const t = await x.typeTarget(app).catch(() => null);
  if (t?.focused_role !== "AXTextArea" || (t.source === "clicked" && t.role === "AXTextArea")) return;
  throw new Error("the box did not take the click: the cursor is still in the page, so nothing was typed. Use the app's menu instead, for example Format > Font > Bigger, or select the text and press cmd+plus");
}

/** Runs one of the steps above; returns its note. */
export async function fastStep(engine, app, step, { signal, target, on }) {
  const { x } = engine;
  if ("menu" in step) {
    const path = menuPath(step.menu);
    if (!path.length) throw new Error('menu needs the way to a command, for example {menu: "Edit > Find > Find…"}');
    if (typeof x.menu !== "function") throw new Error("menu steps are not available here: use the command's key");
    const full = fullMenu(path);
    if (full !== null) {
      await on("click", null, null, path.at(-1));
      const said = await goFull(x, app, full);
      if (said) return said;
      if (full === "toggle") { await x.key(app, "ctrl+cmd+f"); return "pressed ctrl+cmd+f"; }
    }
    if (OPENS_PANEL.test(path.at(-1))) await noteFrame(engine, app);
    await on("click", null, null, path.at(-1));
    try { return `chose ${(await menuOnceOn(x, app, path, signal)).chose ?? path.join(" > ")}`; } catch (e) { const so = signal?.aborted ? null : already(path, e.message); if (so) return so; throw e; }
  }
  if ("keys" in step) { await on("key", null, null, step.keys); return keys(x, app, step.keys, signal); }
  if (HELD_STEPS.some((k) => k in step)) return heldStep(x, app, step, { signal, on });
  if ("read" in step) return read(x, app, step.read, signal);
  if ("follow" in step) return follow(x, app, step, { signal, target, on });
  if ("watch" in step) { const said = await watch(x, app, step, { signal, on }); if (step.press && step.until) await played(x, app, "pattern", goalOf(step.until)); return said; }
  if ("when" in step) return when(x, app, step, { signal, target, on });
  if ("play" in step) {
    const pattern = /pattern|simon|sequence|colou?r|light/i.test(step.play), said = await (pattern ? playPattern : playNumber)(engine, app, step, { signal, on });
    await played(x, app, pattern ? "pattern" : "number", goalOf(step.until));
    return said;
  }
  if ("each" in step) return each(x, app, step, { signal, target, on });
  if ("save" in step) return save(engine, app, step.save, signal);
  if ("choose" in step) return choose(engine, app, step.choose, signal);
  const at = await target(step.into, { field: true });
  await on("click", Array.isArray(at) ? at : null, null, Array.isArray(at) ? undefined : `element ${at}`);
  if (isSlider(at, engine.lastDumps?.get(app))) return setSlider(x, app, at, step.type);
  await x.click(app, at);
  if (step.replace) { await tookClick(x, app); await x.key(app, "cmd+a"); }
  if (step.replace && step.type === "") { await x.key(app, "delete"); return "emptied"; } // the key's own readback says whether it did
  return null; // the engine types, with its own checks
}
