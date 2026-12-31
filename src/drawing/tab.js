// "Draw it in my Excalidraw tab": the drawing goes into a tab of the user's own browser that is open already. Jarvis makes the strokes on a board
// out of sight, as fast as always, and hands them to the tab a few at a time, each lot laid where it belongs: the pointer goes there, then the
// lot comes in through the clipboard, as a person pastes. The page is not scripted, so no setting of Safari is needed. The clipboard comes back.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applescript, jxa } from "../osa/pool.js";
import { parseKey } from "../executor/front-input.js";
import { readLayout } from "../executor/layout.js";

const SAFARI = "com.apple.Safari", PAGE = "excalidraw.com", BARS = 46; // half of what Safari and Excalidraw keep at the top
const MOST_SCREENS = 40, LOOK_MS = 5000, SETTLE = 0.3, BRIEF = 0.12; // a lot that has come in is marked with frames until Escape: only for a moment while more follow

/** The tab with Excalidraw comes to the front. Returns the middle of its board on the screen and its width, or null when there is no such tab. */
export async function showTab({ script = applescript } = {}) {
  try {
    const out = String(await script(`tell application "System Events" to set isOn to exists process "Safari"
if not isOn then return ""
tell application "Safari"
repeat with w in windows
set found to (tabs of w whose URL contains "${PAGE}")
if (count of found) > 0 then
set current tab of w to item 1 of found
set index of w to 1
activate
return bounds of w
end if
end repeat
end tell
return ""`, { timeout: LOOK_MS }));
    const b = out.match(/-?\d+/g)?.map(Number);
    if (b?.length !== 4) return null;
    return { x: Math.round((b[0] + b[2]) / 2), y: Math.round((b[1] + b[3]) / 2) + BARS, wide: b[2] - b[0] };
  } catch { return null; }
}

/** Where a lot of strokes lies: Excalidraw puts the middle of this box under the pointer. */
export function boxOf(parts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of parts) {
    const p = Array.isArray(e.points) && e.points.length ? e.points : [[0, 0], [e.width ?? 0, e.height ?? 0]];
    for (const [px, py] of p) { x0 = Math.min(x0, e.x + px); y0 = Math.min(y0, e.y + py); x1 = Math.max(x1, e.x + px); y1 = Math.max(y1, e.y + py); }
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

/** The point on the screen for a lot, so that the picture's middle `picture` lies on `middle`. */
export const spot = (parts, picture, middle, zoom = 1) => { const b = boxOf(parts); return { x: Math.round(middle.x + (b.x - picture.x) * zoom), y: Math.round(middle.y + (b.y - picture.y) * zoom) }; };

/** The box round everything in Excalidraw's clipboard text; null when it is something else, or empty. Runs inside JXA too: nothing from outside. */
export function boundsOf(text) {
  let all; try { all = JSON.parse(text); } catch { return null; }
  if (!all || all.type !== "excalidraw/clipboard" || !Array.isArray(all.elements) || !all.elements.length) return null;
  let x0 = Infinity, x1 = -Infinity;
  for (const e of all.elements) { const xs = Array.isArray(e.points) && e.points.length ? e.points.map((p) => p[0]) : [0, e.width || 0]; for (const x of xs) { x0 = Math.min(x0, e.x + x); x1 = Math.max(x1, e.x + x); } }
  return { width: x1 - x0, size: text.length };
}

const JXA = `ObjC.import('AppKit'); ObjC.import('CoreGraphics');
function run(argv) {
  const a = JSON.parse(argv[0]);
  const src = $.CGEventSourceCreate($.kCGEventSourceStateHIDSystemState);
  const must = () => { $.NSRunLoop.currentRunLoop.runModeBeforeDate($.NSDefaultRunLoopMode, $.NSDate.date); const f = $.NSWorkspace.sharedWorkspace.frontmostApplication; if (ObjC.unwrap(f.bundleIdentifier) !== a.app) throw new Error('front-lost:' + ObjC.unwrap(f.localizedName) + ':'); };
  const key = (code, flags) => {
    const d = $.CGEventCreateKeyboardEvent(src, code, true), u = $.CGEventCreateKeyboardEvent(src, code, false);
    $.CGEventSetFlags(d, flags); $.CGEventSetFlags(u, flags);
    must(); $.CGEventPost($.kCGHIDEventTap, d); delay(0.03); $.CGEventPost($.kCGHIDEventTap, u); delay(0.05);
  };
  const to = (x, y) => { must(); $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(src, $.kCGEventMouseMoved, $.CGPointMake(x, y), 0)); delay(0.04); };
  if (!a.file && !a.read) { for (const [c, f] of a.keys) key(c, f); return 'ok'; }
  const text = a.read ? null : $.NSString.stringWithContentsOfFileEncodingError(a.file, $.NSUTF8StringEncoding, null);
  if (text && text.isNil()) throw new Error('unreadable ' + a.file);
  const pb = $.NSPasteboard.generalPasteboard, saved = [], items = pb.pasteboardItems;
  for (let i = 0; i < (items.isNil() ? 0 : items.count); i++) {
    const it = items.objectAtIndex(i), types = it.types, kept = [];
    for (let j = 0; j < types.count; j++) { const t = types.objectAtIndex(j), d = it.dataForType(t); if (!d.isNil()) kept.push([t, d]); }
    saved.push(kept);
  }
  let seen = 'ok';
  try {
    if (a.read) {
      pb.clearContents; const n = pb.changeCount;
      for (const [c, f] of a.keys) key(c, f);
      for (let i = 0; i < 30 && pb.changeCount === n; i++) delay(0.05);
      key(a.esc[0], a.esc[1]);
      const t = pb.stringForType($.NSPasteboardTypeString); seen = t.isNil() ? '' : ObjC.unwrap(t);
      if (a.box) seen = JSON.stringify((${boundsOf})(seen));
      return seen;
    }
    pb.clearContents; pb.setStringForType(text, $.NSPasteboardTypeString);
    to(a.x - 1, a.y); to(a.x, a.y);
    key(a.v[0], a.v[1]); delay(a.settle);
    key(a.esc[0], a.esc[1]); // the lot is no longer marked
  } finally {
    pb.clearContents;
    if (saved.length) {
      const out = $.NSMutableArray.array;
      for (const kept of saved) { const it = $.NSPasteboardItem.alloc.init; for (const [t, d] of kept) it.setDataForType(d, t); out.addObject(it); }
      pb.writeObjects(out);
    }
  }
  return 'ok';
}`;

/** Lays one lot of strokes into the tab at `at`. Throws when another app has come to the front: nothing is typed into it. */
export async function putParts(parts, at, { post = (arg) => jxa(JXA, [JSON.stringify(arg)], { timeout: 20000 }), layout = readLayout, folder, settle = SETTLE } = {}) {
  const keys = await layout(), v = parseKey("cmd+v", keys), esc = parseKey("escape", keys), dir = folder ?? mkdtempSync(join(tmpdir(), "jarvis-tab-")), file = join(dir, "parts.json");
  try {
    writeFileSync(file, JSON.stringify({ type: "excalidraw/clipboard", elements: parts, files: {} }));
    await post({ app: SAFARI, file, x: at.x, y: at.y, v, esc, settle });
  } catch (e) {
    const lost = /front-lost:([^:]*):/.exec(e.message);
    throw lost ? new Error(`another app (${lost[1] || "?"}) came to the front; the drawing in the tab stopped`) : e;
  } finally { if (!folder) rmSync(dir, { recursive: true, force: true }); }
}

/** The whole picture comes into view, by Excalidraw's own key (Shift 1); Command 0 is its key for full size. Left out when another app is in front. */
export async function fitTab(key = "shift+1", { post = (arg) => jxa(JXA, [JSON.stringify(arg)], { timeout: 10000 }), layout = readLayout } = {}) {
  try { await post({ app: SAFARI, keys: [parseKey(key, await layout())] }); return true; } catch { return false; }
}

/**
 * Free room in the tab at full size: what the user has there already is not drawn over. It is measured by Excalidraw's own keys (all, copy), the
 * clipboard comes back; then the view goes to the middle of it (Shift 1, Command 0) and as many screens to the right as it is wide (Shift Page Down).
 * Returns what was there ({ width, size }), or null. `wide`: the width of the board on the screen.
 */
export async function freeRoom(wide, { post = (arg) => jxa(JXA, [JSON.stringify(arg)], { timeout: 20000 }), layout = readLayout } = {}) {
  try {
    const keys = await layout(), k = (s) => parseKey(s, keys);
    const there = JSON.parse(String(await post({ app: SAFARI, read: true, box: true, keys: [k("cmd+a"), k("cmd+c")], esc: k("escape") })) || "null");
    if (!there) { await post({ app: SAFARI, keys: [k("cmd+0")] }); return null; }
    const screens = Math.min(MOST_SCREENS, Math.ceil((there.width / 2 + wide / 2) / wide));
    await post({ app: SAFARI, keys: [k("shift+1"), k("cmd+0"), ...Array(screens).fill(k("shift+page_down"))] });
    return there;
  } catch { return null; }
}

/** Excalidraw's page keeps about 5 million characters; a drawing has 1.2 to 2 million (31 Dec 2026). Past that it saves no change any more, the user's own neither. */
export const tooFull = (size) => size + 1_800_000 > 5_000_000;

/**
 * Takes the strokes from the board out of sight to the tab until the board says it is done. `board`: a DrawingBoard that is drawing.
 * Returns how many strokes went over.
 */
export async function feedTab(board, middle, { signal, every = 600, put = putParts, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), zoom = 1 } = {}) {
  const sent = new Set();
  let at = 0, over = false, ended = null, picture = null;
  board.next("done", "stopped").then((e) => { ended = e; });
  for (;;) {
    if (signal?.aborted) return { strokes: sent.size, stopped: true };
    const last = !!ended || board.closed;
    board.tell({ parts: Math.max(0, at - 40) });
    const e = await board.next("parts");
    if (e.event !== "parts") return { strokes: sent.size, why: e.why ?? e.event };
    let all = []; try { all = JSON.parse(e.parts || "[]"); } catch { /* the page was busy: next time */ }
    const fresh = all.filter((p) => !sent.has(p.id)), lot = last ? fresh : fresh.slice(0, -1); // the newest may still be growing
    if (lot.length) {
      picture ??= boxOf(lot.slice(0, 1)); // the first thing drawn is the ground the picture stands on
      await put(lot, spot(lot, picture, middle, zoom), { settle: last ? SETTLE : BRIEF });
      for (const p of lot) sent.add(p.id);
      at = (e.from ?? 0) + all.length - 1;
    }
    if (over) return { strokes: sent.size, ...(ended?.event === "stopped" && { stopped: true }) };
    if (last) over = true; else await wait(every); // once more after the end: what came in the last moment
  }
}
