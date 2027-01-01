// "Draw a tiger": the whiteboard (Excalidraw, in a tab of Safari; the one that is open, if there is one) comes up at once; out of sight a free photo is found, the best of several is chosen by the
// Mac's own picture recognition, and Jarvis draws it stroke by stroke with its own mouse. Needs no AI. Stopped, it can be gone on with.
import { DrawingBoard, drawProgram } from "../../drawing/board.js";
import { fetchPicture, findPictures, isOf, named } from "../../drawing/pictures.js";
import { design } from "../../drawing/design.js";
import { pick } from "../../drawing/pick.js";
import { stockBytes, stockPhoto } from "../../drawing/stock.js";
import { fromAgency, isClean, isLettered } from "../../drawing/marks.js";
import { isClaude } from "../../claude-control.js";
import { hasSetting, IMAGINED, isName, isScene, isOne, mainThing, searchWords, UNFIT } from "../../drawing/words.js";
import { changeDrawing, drawingNow, laterChanges } from "../../drawing/change.js";
import { describeStyle } from "../../drawing/style.js";
import { Live } from "../../drawing/live.js";
import { Sheet } from "../../drawing/tab.js";
import { homedir } from "node:os";
import { join } from "node:path";

/** The pointer's colours while Claude or Codex has the Mac, as everywhere (BrandPalette.orangeMark, blackMark); empty is Jarvis's blue. */
const ORANGE = "ffd3bd,e88a68,d97757,c6552f,431a08", BLACK = "c9c9d0,4a4a52,26262b,0e0e11,000000";
const coloursOf = (client) => (!client ? "" : isClaude(client) ? ORANGE : BLACK);
/** The board is open before it is known who asked, so its pointer follows the circle's colour for as long as the board is there. */
function colour(rt, board) {
  let now = "";
  const leave = rt.claude?.watch?.((client) => {
    if (board.closed) { leave?.(); return; }
    if (coloursOf(client) !== now) board.tell({ colours: (now = coloursOf(client)) });
  });
}
/** Busy photo sites are asked once more after this, when all they gave shows somebody else as well. */
const ANEW_MS = 2500;
const LIKENESS = /\b(?:figures?|wax(?:works?)?|madame tussauds|statues?|busts?|signatures?|signed|autographs?|graves?|tomb(?:stone)?|plaques?|murals?|logos?|collage)\b/i;
/** Until the first stroke: when it says that it takes a moment, when a picture of its own is begun in case the search ends with nothing, and when that one is taken. */
const SAY_MS = 10_000, OWN_MS = 7000, DUE_MS = 17_000, SEEN = 40;
const CANDIDATES = 10, LOOK_MS = 4200, SMALL_MS = 1500, LETTERS_MS = 4000, TRIES = 6, OPEN = 2;
export const DRAW_HELP = "- `draw_picture`: `{subject, place?, shape?, style?}` — draws a picture of anything (animal, person, place, thing, scene) on the Excalidraw whiteboard in Safari by itself, beside what is there already, stroke by stroke, in about two minutes. Use it for every request to draw, paint or sketch something, unless the user names another app or wants a diagram. `subject`: what to draw in a few English words (\"a red fox in the snow\"). `place`: full (default), left or right half of the screen. `style`: only when they name a manner (\"Van Gogh\", \"a pencil drawing\"); with `same: true` the drawing on the screen is painted again that way. `there: true` when they want it in the drawing window or tab that is already open. Every drawing is saved by itself in Pictures, in “Jarvis Drawings”, and stays open in Excalidraw to be changed by hand.";
export const DRAW_PROPERTIES = { subject: { type: "string" }, place: { type: "string", enum: ["full", "left", "right"] }, shape: { type: "string", enum: ["tall", "wide"] }, style: { type: "string" }, same: { type: "boolean" }, there: { type: "boolean" } };
const ASKED = /\b(?:draw|drawing|paint|painting|sketch|excalidraw|whiteboard|illustration|portrait|(?:picture|image) of|zeichne\w*|mal(?:e|en)?|dessin\w*|peins|dibuj\w*|teken\w*)\b/i;
export const wantsPicture = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && ASKED.test(m.content));
const bare = (s) => String(s).replace(/^(?:an?|the|some) /i, "").trim();
export const WAIT_WORDS = "I'm working out how to draw this. One moment.";
const spoken = (s) => (/^(?:an?|the|some) /i.test(s) ? `your ${bare(s)}` : s);

const manner = (s) => (s?.name ? ` in ${s.name}` : "");

// What is told of a drawing holds no word of a photo, its title or where it came from: asked about the picture, Jarvis says what is in it (Solomon, 31 Dec 2026).
const from = (p) => (p.own ? ", after a picture it thought up itself" : "");
const KIND = (b) => (b[0] === 0x89 ? "image/png" : b[0] === 0xff ? "image/jpeg" : b.subarray(0, 4).toString() === "RIFF" ? "image/webp" : null), SHOWN_MOST = 900_000;
/** The picture itself for the one who answers questions about it, for as long as the drawing stands. */
const shown = (agent, bytes) => { const mimeType = bytes?.length < SHOWN_MOST && KIND(bytes); if (agent && mimeType) agent.drawn = { data: bytes.toString("base64"), mimeType, at: Date.now() }; };

/** The best photo's bytes: small copies are judged first, then the chosen one is fetched whole. */
export async function choose(board, subject, { signal, find = findPictures, get = fetchPicture, log, used = new Set(), wide = false, failed = [], stock = stockPhoto, more = true, pause = ANEW_MS, rt, poor, whole = subject, meant = null }) {
  const kept = () => { const p = stock(subject); if (p) log?.(`drawing: no photo from the sites, so the kept one (${failed.join("; ").slice(0, 160) || "none fitted"})`); return p ? { picture: p, bytes: stockBytes(p) } : null; };
  let all = await find(subject, { signal, log, failed });
  const main = searchWords(subject).split(" ");
  const thing = mainThing(subject);
  if (!all.length && failed.length) { const p = kept(); if (p) return p; } // they are too busy or out of reach: no use in asking again
  if (!all.length && main.length > 1 && thing !== main.join(" ")) all = await find(thing, { signal, log, failed });
  if (isName(subject)) all = all.filter((p) => p.sure || (named(p.title, subject) && (LIKENESS.test(subject) || !LIKENESS.test(p.title)))); // only what carries the whole name, and no wax figure
  const fresh = all.filter((p) => !used.has(p.url)), list = (fresh.length ? fresh : all).slice(0, CANDIDATES);
  if (!list.length) return kept();
  if (list[0].score < 1) poor?.();
  const order = await judged(board, list, { subject, main, thing: thing.split(" "), whole }, { get, signal, rt });
  // A misheard name ("starry knight", 31 Dec 2026): what was meant is drawn and named, looked for once more when no picture showed it.
  if (order.meant && !order.length && !meant) { const next = await choose(board, order.meant, { signal, find, get, log, used, failed, stock, more, pause, rt, poor, meant: order.meant }); return next && { ...next, meant: order.meant }; }
  if (order.meant) meant = order.meant;
  // Nothing of it in any of them: a wider search, and rather no picture than one of something else.
  if (!order.length) poor?.();
  if (!order.length && thing !== main.join(" ") && !wide) return choose(board, thing, { signal, find, get, log, used, wide: true, failed, stock, pause, rt, poor, whole });
  if (!order.picked && (order[0]?.company || order[0]?.vague)) { // one alone was asked for, and in none of them it stands there clearly alone
    const own = stock(subject);
    if (own && !used.has(own.url)) return kept();
    if (more && order[0].company) {
      if (failed.length) await new Promise((ok) => setTimeout(ok, pause));
      const next = await choose(board, subject, { signal, find: (s, o) => find(s, { ...o, thorough: true }), get, log, used, wide, failed: [], stock: () => null, more: false, rt }).catch(() => null);
      if (next && !next.picture.company) return next;
    }
  }
  let second = null; // a poster or a collage, only when there is nothing better; the one who looked at the pictures has refused those already
  for (const p of order.slice(0, TRIES)) {
    const bytes = await get(p, { signal }).catch(() => null), heard = {};
    if (!bytes || !await isClean(board, p, bytes, { wait: LETTERS_MS, log, heard })) continue;
    const taken = { picture: p, bytes, ...(meant && { meant }) };
    if (order.picked || !isLettered(heard.words, whole)) return taken;
    log?.("drawing: a picture full of lettering, so another one first");
    second ??= taken;
  }
  return second ?? kept();
}

/** The photos that show it, best first. */
async function judged(board, list, { subject, main, thing, whole = subject }, { get, signal, rt }) {
  // The small copies and the look together have LOOK_MS: with the search before it the picture stands within seven seconds (Solomon, 31 Dec 2026).
  const due = Date.now() + LOOK_MS, late = (v) => new Promise((ok) => setTimeout(ok, Math.max(0, due - Date.now()), v).unref?.());
  const small = await Promise.all(list.map((p) => get(p, { small: true, wait: SMALL_MS, signal }).catch(() => null)));
  const called = () => list.filter((p) => p.sure || isOf(p.title, subject)); // nobody looked: only what is called so
  if (!small.some(Boolean)) return called();
  const answer = board.next("looked"), person = list.some((p) => p.person && isOf(p.title, subject)), name = isName(subject);
  board.tell({ look: small.map((b) => b?.toString("base64") ?? ""), wanted: main, thing, person, name, alone: person || isOne(subject) });
  const heard = {}, eye = pick(rt, whole, list, small, heard); // at the same time as the Mac itself
  const { scores, other = [], company = [], vague = [] } = await Promise.race([answer, late({})]); // a Mac short of memory: then the titles decide
  const n = await Promise.race([eye, late(null)]), first = (rest) => Object.assign([list[n], ...rest.filter((p) => p.url !== list[n].url)], { picked: true });
  if (heard.meant) return Object.assign(n === -1 ? [] : first(called()), { meant: heard.meant }); // misheard: the one who knew what was meant decides alone
  if (n === -1) return [];
  if (!scores) return n === null ? called() : first(called());
  const right = list.map((p, i) => ({ p, v: p.score + (scores[i] ?? 0), other: other[i], company: company[i], vague: vague[i] })).filter((x) => !x.other).sort((a, b) => b.v - a.v);
  const order = [...right.filter((x) => !x.company), ...right.filter((x) => x.company)].map(({ p, company: c, vague: v }) => (c || v ? { ...p, company: c, vague: v } : p)); // one alone was asked for: nobody else in the picture, if there is such a photo
  return n === null ? order : first(order);
}

/** Waits for the drawing's end. A stop pauses it, so that "go on" has something to go on with. */
async function finish(rt, it, signal, at = null) {
  const stop = () => { it.paused = true; it.board.tell({ pause: true }); };
  let ended = it.board.next("done", "stopped");
  if (signal?.aborted) stop(); else signal?.addEventListener("abort", stop, { once: true });
  const gone = new Promise((ok) => signal?.addEventListener("abort", () => ok({ event: "paused" }), { once: true }));
  let e = signal?.aborted ? { event: "paused" } : at ?? await Promise.race([ended, gone]);
  while (e.event === "done") { // wishes said meanwhile: the picture is ready when they are painted too
    ended = it.board.next("done", "stopped");
    it.whole = true;
    const waited = await Promise.race([Promise.resolve(it.changes).then(() => laterChanges(rt, it)), gone]);
    if (waited?.event) { e = waited; break; }
    if (!it.paints) break;
    it.paints = false;
    e = await Promise.race([ended, gone]);
  }
  signal?.removeEventListener("abort", stop);
  if (e.event === "paused") return { app: "Drawing", text: "stopped by the user" };
  if (rt.drawing === it) rt.drawing = null;
  if (e.event === "done") { rt.drawn = Object.assign(it, { at: Date.now() }); if (it.failed) return { app: "Drawing", text: it.asked && it.other ? `error: ${it.failed}` : `ok: ${it.asked ? (it.did ? "Done." : "") : `Here is ${spoken(it.subject)}${manner(it.style)}.`} ${it.failed}` }; if (it.asked) return { app: "Drawing", text: "ok: Done." }; }
  if (e.event === "done") return { app: "Drawing", text: `ok: Here is ${spoken(it.subject)}${manner(it.style)}.` };
  if (it.board.crashed) return { crashed: true, text: CRASHED };
  return { app: "Drawing", text: e.event === "closed" ? "error: the drawing window was closed before the picture was finished" : e.why === "offline" || e.why === "board" ? NO_PAGE : `error: the drawing could not be finished (${e.why ?? e.event})` };
}

/** "Give him a hat", said when the drawing was finished: only that part is drawn again. */
async function again(rt, words, signal) {
  const it = rt.drawing?.paused ? rt.drawing : rt.drawn;
  if (!it || it.board.closed) return { text: "error: there is no drawing on the screen any more" };
  const more = it.paused; // stopped in the middle: it goes on with the change
  Object.assign(it, { paused: false, asked: true, did: false, other: false, failed: null });
  if (it.live) { const why = await it.live.again().catch((e) => `I could not get at the whiteboard in Safari (${e.message})`); if (why) return { text: `error: ${why}` }; }
  rt.drawing = it;
  if (it.wish !== words) { it.wish = words; void changeDrawing(rt, it, words); }
  if (more) { const end = finish(rt, it, signal); it.board.tell({ go: true }); return onPage(rt, it, end); }
  return onPage(rt, it, finish(rt, it, signal, { event: "done" })); // nothing is painted until the change is known
}

const WHOLE_MS = 5000;
/** The picture that is drawn there, with everything that was changed in it; or the photo it began with. */
async function pictureOf(it) {
  const whole = it.board.next("whole");
  it.board.tell({ whole: true });
  const { pictures } = await Promise.race([whole, new Promise((ok) => setTimeout(ok, WHOLE_MS, {}).unref?.())]);
  return pictures?.[0] ? Buffer.from(pictures[0], "base64") : it.bytes;
}

const NO_PAGE = "error: I can't reach the page I draw on, excalidraw.com, so I can't draw right now; check the internet and ask me again";
const CRASHED = "error: the drawing program stopped by itself, twice; ask me again, and if it happens again install Jarvis anew";
/** A drawing program that broke down is started once more; nothing else is tried twice, and every reason stands in the log. */
export async function runDraw(args = {}, o = {}) {
  let r = await drawOnce(args, o);
  if (r.crashed && !args.change && !o.signal?.aborted) { o.rt?.log?.("drawing: the program broke down; once more"); r = await drawOnce(args, o); }
  const fresh = args.change && (o.rt?.drawn?.fresh ?? o.rt?.drawing?.fresh);
  if (fresh && !o.signal?.aborted) { for (const it of [o.rt.drawn, o.rt.drawing]) if (it) it.fresh = it.failed = null; r = await runDraw({ subject: fresh }, o); } // it was no change but another picture
  const { crashed: _, ...told } = r;
  if (args.instead && !/^(?:error|stopped)/.test(told.text)) told.text += ` I used Excalidraw, because I can't draw well in ${args.instead} yet.`;
  if (/^error/.test(told.text)) o.rt?.log?.(`drawing failed (${JSON.stringify(args).slice(0, 160)}): ${told.text}`);
  return told;
}
/** Why nothing is drawn, in words for the user. */
const nothing = (subject, failed) => (failed.length && failed.every((m) => /fetch failed|network|ENOTFOUND|ECONN/i.test(m)) ? "error: I can't reach the internet, so I can't draw that right now"
  : `error: I can't draw ${bare(subject)} well enough right now; ask me again in a minute, or in other words`);
const later = (ms) => new Promise((ok) => setTimeout(ok, ms).unref?.());
/** What was found for a request, for the next time it is asked. */
export const remembered = (rt, find) => async (subject, o) => {
  const kept = (rt.pictures ??= new Map(rt.keptPictures?.() ?? [])), key = subject.toLowerCase() + (find.shape ? ` (${find.shape})` : ""), used = rt.drawnFrom ?? new Set();
  const had = kept.get(key)?.filter((p) => !fromAgency(p)); // lists of earlier versions still hold agency pictures
  if (!o.thorough && had?.some((p) => !used.has(p.url))) return had;
  const list = await find(subject, o);
  if (list.length) { kept.delete(key); kept.set(key, list); if (kept.size > SEEN) kept.delete(kept.keys().next().value); rt.keepPictures?.(kept); }
  return list;
};

/** The picture to draw after: the best that is found, or the one Claude thinks up meanwhile when the search has nothing good, so that the first stroke is never late. */
async function chosenFor(rt, board, subject, { signal, find = findPictures, own = OWN_MS, due = DUE_MS, ...o }) {
  let sketch = null, ended = false;
  const think = () => { if (!sketch && !ended && rt.designer) sketch = design(rt, subject, { signal }).catch(() => null); };
  rt.picker?.warm?.();
  const rare = IMAGINED.test(subject) || isScene(subject);
  if (rare) think(); // its own takes about as long as the first stroke may
  const search = choose(board, subject, { ...o, signal, rt, poor: think, find: remembered(rt, find) }).catch((e) => { o.log(`drawing: ${e.message}`); return null; });
  const slow = setTimeout(think, own);
  let found = await Promise.race([search, later(due).then(() => sketch).then((s) => s ?? search)]);
  clearTimeout(slow);
  if ((rare || hasSetting(subject)) && found?.picture.file) { think(); found = await sketch ?? found; } // a kept photo shows the thing alone
  if (!found && !signal?.aborted && !board.closed) { think(); found = await sketch; }
  ended = true;
  if (sketch && !found?.picture.own) rt.designer.renew?.(); // not needed any more
  return found;
}

/** The end of a drawing on the whiteboard in Safari: the page gets it, then all drawings there are seen together. */
const onPage = (rt, it, end) => { const over = laidDown(rt, it, end); if (it.live) it.live.over = over.catch(() => {}); return over; };
async function laidDown(rt, it, end) {
  const told = await end, { live } = it;
  if (!live || told.crashed) { live?.rest(); return told; }
  const laid = live.settle().then(() => null, (e) => e.message);
  if (it.paused) { void laid.then((why) => why && rt.log?.(`drawing: ${why}`)); return told; } // "stop" is answered at once
  const why = await laid;
  rt.log?.(`drawing: ${live.laid} parts on the whiteboard${why ? `; ${why}` : ""}`);
  if (!/^ok/.test(told.text)) return told;
  if (why) return { app: "Drawing", text: `error: I could not finish the drawing on your whiteboard (${why}); it is saved in Pictures, Jarvis Drawings` };
  await live.all().catch((e) => rt.log?.(`drawing: ${e.message}`));
  return live.full ? { ...told, text: `${told.text} This whiteboard is full now and won't keep further changes by itself. The drawing is saved in Pictures, Jarvis Drawings.` } : told;
}

/** Where a finished drawing is kept, without its ending: Jarvis saves every drawing by itself (Solomon, 31 Dec 2026). Pictures needs no permission. */
export function keptAs(subject, { now = new Date(), folder = join(homedir(), "Pictures", "Jarvis Drawings") } = {}) {
  const name = String(subject).replace(/[^\p{L}\p{N} '&,-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Drawing", two = (n) => String(n).padStart(2, "0");
  return join(folder, `${name[0].toUpperCase()}${name.slice(1)} ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`);
}

async function drawOnce({ subject, place = "full", shape, change, style: wanted, same, there, again: anew } = {}, { rt = {}, agent, signal, program = drawProgram(), open = (...a) => new DrawingBoard(...a), find, get, folder, sheet = process.platform === "darwin" && !process.env.NODE_TEST_CONTEXT ? (o) => new Sheet(o) : null } = {}) {
  if (change) return again(rt, String(change), signal);
  const model = same && wanted ? drawingNow(rt) : null; // "make the same image in Van Gogh style"
  if (same && !model && !subject) return { text: "error: there is no drawing on the screen any more; say what to draw" };
  if (model) { subject = model.subject; place = model.place ?? place; }
  subject = String(subject ?? "").replace(/\s+/g, " ").trim().replace(/^(?:(?:an?|the|some) )+(?=(?:an?|the|some) )/i, "").slice(0, 120); // "a, um, an octopus"
  if (!subject && anew) { subject = rt.askedToDraw?.subject ?? ""; shape ??= rt.askedToDraw?.shape; }
  if (!subject) return { text: "error: say what to draw" };
  if (UNFIT.test(subject)) return { text: "error: that is nothing Jarvis draws; suggest something else" };
  wanted = String(wanted ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  rt.askedToDraw = { subject, place, ...(shape && { shape }), at: Date.now(), said: rt.lastSaid }; // for "draw it again"
  if (!program) return { text: "error: the drawing program is missing in this copy of Jarvis" };
  const log = (s) => rt.log?.(s), told = (p) => agent && (agent.did ??= []).push({ app: "Drawing", steps: [`draws ${subject} with its own mouse on its drawing board${from(p)}`] });
  const described = wanted ? describeStyle(rt, wanted, subject) : null; // thought about while the photo is looked for
  let chosen = null;
  if (model) { const bytes = await pictureOf(model); if (bytes) chosen = { picture: model.picture, bytes }; }
  const old = rt.drawing;
  if (old && !old.board.closed) {
    if (old.paused && old.subject === subject && !wanted && !anew) { 
      const why = old.live && await old.live.again().catch((e) => e.message);
      if (!why) { old.paused = false; told(old.picture); const end = finish(rt, old, signal); old.board.tell({ go: true }); return onPage(rt, old, end); }
      log(`drawing: begun anew, ${why}`);
    }
    old.board.tell({ stop: true });
  }
  rt.drawing = null;
  const boards = (rt.boards = (rt.boards ?? []).filter((b) => !b.closed));
  // Always on the whiteboard in Safari (Solomon, 1 Jan 2027). A window of Jarvis's own is only for a Mac on which Safari cannot be used.
  const before = sheet ? rt.onPage : null; // a drawing that is being stopped is laid down first
  let mine = !sheet && there ? boards.findLast((b) => !b.closed) : null;
  const own = () => {
    while (boards.length >= OPEN) boards.shift().tell({ close: true }); // a page each: they would fill the memory
    const b = open(program, ["--place", ["left", "right"].includes(place) ? place : "full"], { log });
    boards.push(b);
    return b;
  };
  let board = mine ?? (sheet ? open(program, ["--hidden", "--sheet", "--place", "full"], { log }) : own());
  let live = sheet ? new Live({ sheet: sheet({ log }), board, signal, log }) : null;
  const up = live && Promise.resolve(before?.over).then(() => before?.last).then(() => { before?.board.tell({ close: true }); return live.ready(); });
  if (live) rt.onPage = live;
  colour(rt, board);
  const shut = () => { if (!mine) board.tell({ close: true }); if (live) { if (rt.onPage === live) rt.onPage = null; void up.then((ok) => ok && live.turn(() => live.sheet.tool("hand"))).catch(() => {}); } }; // a board that was open before stays, with what is on it
  const used = (rt.drawnFrom ??= new Set());
  const failed = [];
  // The board is still empty after ten seconds: one sentence, without a time that sounds like the whole drawing, and gone at the first stroke (Solomon, 31 Dec 2026).
  let said = false; const wait = setTimeout(() => { said = true; agent?.emit?.({ type: "aside", text: WAIT_WORDS, beside: true }); }, SAY_MS);
  const quiet = () => { clearTimeout(wait); if (said) agent?.emit?.({ type: "aside", text: "", beside: true }); said = false; };
  const first = () => board.next("first", "closed").then(quiet);
  first();
  const sought = find ?? findPictures, shaped = ["tall", "wide"].includes(shape) ? Object.assign((q, o) => sought(q, { ...o, shape }), { shape }) : find;
  chosen ??= await chosenFor(rt, board, subject, { signal, log, used, failed, ...(shaped && { find: shaped }), ...(get && { get }) });
  if (!chosen) quiet();
  if (chosen?.meant) { subject = chosen.meant; rt.askedToDraw = { ...rt.askedToDraw, subject }; }
  if (signal?.aborted) { shut(); return { text: "stopped by the user" }; }
  if (board.crashed) return { crashed: true, text: CRASHED };
  if (board.closed) return { text: "error: the drawing window was closed" };
  if (!chosen) { shut(); return { text: nothing(subject, failed) }; }
  let style = await described;
  if (wanted && !style) { shut(); if (model) rt.drawn = model; return { text: `error: I could not work out how “${wanted}” looks${rt.styler ? "" : "; for that I need Claude Code on this Mac"}` }; }
  if (style?.none) style = null; // the words were no manner
  if (signal?.aborted) { shut(); return { text: "stopped by the user" }; }
  if (live && !(await up)) { // Safari cannot be used here
    board.tell({ close: true });
    live = rt.onPage = null;
    board = boards.findLast((b) => !b.closed) ?? own();
    mine = null;
    colour(rt, board); first();
  }
  if (signal?.aborted) { shut(); return { text: "stopped by the user" }; }
  used.add(chosen.picture.url);
  log(`drawing: ${subject} from ${chosen.picture.from}: ${chosen.picture.title}, ${chosen.picture.licence ?? ""} ${chosen.picture.url}`);
  told(chosen.picture); shown(agent, chosen.bytes);
  const it = (rt.drawing = { board, subject, place, picture: chosen.picture, bytes: chosen.bytes, style, paused: false, live }), end = finish(rt, it, signal);
  const begun = live?.begin().catch((e) => { log(`drawing: ${e.message}`); it.lost = e.message; board.tell({ stop: true }); });
  board.tell({ picture: chosen.bytes.toString("base64"), ...(style && { style }), save: keptAs(subject, { folder }) });
  if (!live) return end;
  const r = await onPage(rt, it, end);
  await Promise.race([begun, later(0)]);
  return it.lost ? { app: "Drawing", text: `error: I could not draw on the whiteboard in Safari (${it.lost})` } : r;
}
