// The whiteboard in the user's own Safari tab. Jarvis makes the strokes on a board of its own that lies exactly over the picture's place in the tab,
// at the tab's own zoom, and at the end the whole drawing comes into the tab underneath, once, through the clipboard, as a person pastes. So the
// last stroke stays where it is (Solomon, 1 Jan 2027: the picture slipped at the end). The page is not scripted, so no setting of Safari is needed:
// only keys, the wheel and the clipboard, which comes back. Where the page stands is measured with a mark nobody sees.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applescript, jxa } from "../osa/pool.js";
import { parseKey } from "../executor/front-input.js";
import { readLayout } from "../executor/layout.js";
import { areaOf, gistOf, glide, viewFor, viewOf, wentBack, zoomFor } from "./sheet.js";

const SAFARI = "com.apple.Safari", PAGE = "excalidraw.com", LOOK_MS = 5000, LOAD_MS = 20_000, BUSY_MS = 15_000, TRIES = 6, ASTRAY = 40;
const PACE = 0.014, SLOWEST = 0.06, GLIDE_S = 1.2, BY_KEYS = 2; // seconds between two turns of the wheel; from this try on the page zooms by its keys
/** What this Mac's page keeps up with, learned from its first miss. */
const speed = { pace: PACE };
const USUAL = { w: 1160, h: 768 }, SMALL = 0.7; // a picture as Jarvis makes them; a window that shows it smaller than this is made larger
const AWAY_MS = 20_000; // so long the user may look at something else before the tab comes forward again for the last step
const QUIET_S = 2; // and so long nobody may have typed before it does
const OFF = 3; // points: a drawing farther than this from its place is laid again
const NEAR = 0.75; // points: a view this close to the wish is right

/** A whiteboard of the user's own; a shared room is somebody else's too, so it is left alone. Runs inside JXA too: nothing from outside. */
export function isBoard(url) { return /^https:\/\/excalidraw\.com(?:\/|$)/.test(String(url)) && !/#(?:room|json)=/.test(String(url)); }
/** The same in AppleScript. */
const BOARD = `on isBoard(u)
if class of u is not text then return false
if u is "https://${PAGE}" then return true
return (u starts with "https://${PAGE}/") and (u does not contain "#room=") and (u does not contain "#json=")
end isBoard
`;

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const box = (out) => { const b = String(out).match(/-?\d+/g)?.map(Number); return b?.length === 4 ? { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] } : null; };

/**
 * The tab with Excalidraw comes to the front; only when there is none is one opened, in the window that is in front. Returns
 * { win, opened }: the window on the screen, and whether the tab is new.
 */
export async function showTab({ script = applescript, open = true } = {}) {
  const out = String(await script(`${BOARD}tell application "Safari"
if not running then
if not ${open} then return ""
launch
end if
repeat with w in windows
set nr to 0
try
if my isBoard(URL of current tab of w) then set nr to index of current tab of w
if nr is 0 then
set us to URL of tabs of w
repeat with i from 1 to count of us
if my isBoard(item i of us) then
set nr to i
exit repeat
end if
end repeat
end if
end try
if nr > 0 then
set current tab of w to tab nr of w
if miniaturized of w then set miniaturized of w to false
set index of w to 1
activate
return {"old", bounds of w}
end if
end repeat
if not ${open} then return ""
if (count of (windows whose visible is true)) is 0 then
make new document with properties {URL:"https://${PAGE}"}
else
tell window 1 to set current tab to (make new tab with properties {URL:"https://${PAGE}"})
end if
activate
return {"new", bounds of window 1}
end tell`, { timeout: LOOK_MS * 2 }));
  const win = box(out);
  return win ? { win, opened: out.includes("new") } : null;
}

/** The window while the whiteboard is what the user sees; null when another app or another tab is in front. */
export async function seenTab({ script = applescript } = {}) {
  try {
    return box(await script(`${BOARD}tell application "Safari"
if not running then return ""
if not frontmost then return ""
if not (my isBoard(URL of current tab of window 1)) then return ""
return bounds of window 1
end tell`, { timeout: LOOK_MS }));
  } catch { return null; }
}

/** The page has come: its tab carries its name. */
const named = async (script) => /excalidraw/i.test(String(await script(`tell application "Safari" to return name of current tab of window 1`, { timeout: LOOK_MS })));

// A list of small steps, done one after the other, each only while Safari is in front: nothing is typed into another app.
// Keys that take, bring or remove something also need the whiteboard as the tab in front: the same keys would work in an email.
export const JXA = `ObjC.import('AppKit'); ObjC.import('CoreGraphics');
const gistOf = ${gistOf};
const isBoard = ${isBoard};
function run(argv) {
  const a = JSON.parse(argv[0]), out = [], k = a.keys, end = Date.now() + 45000; // before the caller gives up, so that the clipboard always comes back
  if (a.idle) return JSON.stringify($.CGEventSourceSecondsSinceLastEventType($.kCGEventSourceStateHIDSystemState, $.kCGEventKeyDown));
  if (a.screen) { // the free part of the display the window stands on, counted as AppleScript does: from the top left corner of the first display
    const all = $.NSScreen.screens, top = all.objectAtIndex(0).frame.size.height, x = a.screen.x + a.screen.w / 2, y = top - a.screen.y - a.screen.h / 2;
    let s = all.objectAtIndex(0);
    for (let i = 0; i < all.count; i++) { const r = all.objectAtIndex(i).frame; if (x >= r.origin.x && x < r.origin.x + r.size.width && y >= r.origin.y && y < r.origin.y + r.size.height) s = all.objectAtIndex(i); }
    const f = s.visibleFrame; return JSON.stringify([f.origin.x, top - f.origin.y - f.size.height, f.origin.x + f.size.width, top - f.origin.y]);
  }
  const src = $.CGEventSourceCreate($.kCGEventSourceStateHIDSystemState);
  const must = (board) => { if (Date.now() > end) throw new Error('the steps took too long'); $.NSRunLoop.currentRunLoop.runModeBeforeDate($.NSDefaultRunLoopMode, $.NSDate.date); const f = $.NSWorkspace.sharedWorkspace.frontmostApplication; if (ObjC.unwrap(f.bundleIdentifier) !== a.app) throw new Error('front-lost:' + ObjC.unwrap(f.localizedName) + ':'); if (board && !isBoard(address())) throw new Error('front-lost:another tab:'); };
  const address = () => { try { return Application('Safari').windows[0].currentTab.url(); } catch (e) { return ''; } };
  const post = (e) => $.CGEventPost($.kCGHIDEventTap, e);
  const key = (c) => {
    const d = $.CGEventCreateKeyboardEvent(src, c[0], true), u = $.CGEventCreateKeyboardEvent(src, c[0], false);
    $.CGEventSetFlags(d, c[1]); $.CGEventSetFlags(u, c[1]);
    must(c === k.copy || c === k.paste || c === k.all || c === k.remove); post(d); delay(0.03); post(u); delay(0.05);
  };
  const mouse = (t, x, y) => { must(t === $.kCGEventLeftMouseDown); post($.CGEventCreateMouseEvent(src, t, $.CGPointMake(x, y), 0)); delay(0.04); };
  const to = (x, y) => { mouse($.kCGEventMouseMoved, x - 1, y); mouse($.kCGEventMouseMoved, x, y); };
  const pb = $.NSPasteboard.generalPasteboard, saved = [], items = pb.pasteboardItems;
  const uses = a.steps.some((s) => ['probe', 'copy', 'paste'].includes(s[0]));
  for (let i = 0; i < (!uses || items.isNil() ? 0 : items.count); i++) {
    const it = items.objectAtIndex(i), types = it.types, kept = [];
    for (let j = 0; j < types.count; j++) { const t = types.objectAtIndex(j), d = it.dataForType(t); if (!d.isNil()) kept.push([t, d]); }
    saved.push(kept);
  }
  let mine = pb.changeCount; // the clipboard as Jarvis left it; when the user copies something meanwhile, that stays
  const put = (text) => {
    const it = $.NSPasteboardItem.alloc.init; it.setStringForType(text, $.NSPasteboardTypeString); it.setStringForType('', 'org.nspasteboard.TransientType');
    pb.clearContents; pb.writeObjects($.NSArray.arrayWithObject(it)); mine = pb.changeCount;
  };
  const lies = () => { const p = $.CGEventGetLocation($.CGEventCreate($())); return [p.x, p.y]; };
  const ours = (t) => ObjC.unwrap(t.substringToIndex(Math.min(40, Number(t.length)))).startsWith('{"type":"excalidraw/clipboard"');
  const copy = (most) => {
    pb.clearContents; mine = pb.changeCount; const n = mine; key(k.copy);
    for (let i = 0; i < most && pb.changeCount === n; i++) delay(0.05);
    const t = pb.stringForType($.NSPasteboardTypeString); if (!t.isNil() && ours(t)) mine = pb.changeCount; return t.isNil() ? null : gistOf(ObjC.unwrap(t));
  };
  try {
    for (const s of a.steps) {
      if (s[0] === 'key') key(k[s[1]]);
      else if (s[0] === 'to') to(s[1], s[2]);
      else if (s[0] === 'wait') delay(s[1]);
      else if (s[0] === 'click') { to(s[1], s[2]); mouse($.kCGEventLeftMouseDown, s[1], s[2]); mouse($.kCGEventLeftMouseUp, s[1], s[2]); }
      else if (s[0] === 'turn') {
        const e = $.CGEventCreateScrollWheelEvent2(src, $.kCGScrollEventUnitPixel, 2, -s[2], -s[1], 0);
        $.CGEventSetFlags(e, s[3] ? 0x100000 : 0); must(); post(e); delay(a.pace);
      } else if (s[0] === 'probe') { // a mark of one point that cannot be seen; taken away only when it is what is marked
        // s[4]: the mark stays, and stays marked. The user's hand may move the pointer meanwhile: then the mark tells nothing, and it is done again.
        const id = s[3]; let g = null, still = false;
        for (let n = 0; n < 3 && !still; n++) {
          to(s[1], s[2]);
          put(JSON.stringify({ type: 'excalidraw/clipboard', elements: [{ id, type: 'rectangle', x: 0, y: 0, width: 1, height: 1, angle: 0, opacity: 0, strokeColor: 'transparent', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, customData: { jarvis: { probe: id } } }], files: {} }));
          key(k.paste); g = null;
          for (let i = 0; i < 5; i++) { delay(0.06); g = copy(6); if (g && g.count === 1 && g.probes.length === 1 && g.probes[0].id === id) break; g = null; }
          if (!g) break;
          const [px, py] = lies(); still = s[4] || Math.abs(px - s[1]) <= 1 && Math.abs(py - s[2]) <= 1;
          if (!s[4]) key(k.remove);
        }
        if (g && still) out.push({ X: s[1], Y: s[2], x: g.probes[0].x, y: g.probes[0].y }); else { key(k.out); out.push(null); break; }
      } else if (s[0] === 'drop') { // takes away what is marked, only when it is exactly this lot
        const g = copy(60), sure = !!g && g.count === s[2] && (g.probes.some((p) => p.id === s[1]) || g.lots.some((l) => l.id === s[1]));
        if (sure) key(k.remove); out.push(sure);
      } else if (s[0] === 'copy') out.push(copy(s[1] || 30));
      else if (s[0] === 'paste') {
        const text = $.NSString.stringWithContentsOfFileEncodingError(s[1], $.NSUTF8StringEncoding, null);
        if (text.isNil()) throw new Error('unreadable ' + s[1]);
        put(text); key(k.paste);
      }
    }
  } finally {
    const t = pb.stringForType($.NSPasteboardTypeString), back = uses && (pb.changeCount === mine || (!t.isNil() && ours(t)));
    if (back) pb.clearContents;
    if (back && saved.length) {
      const all = $.NSMutableArray.array;
      for (const kept of saved) { const it = $.NSPasteboardItem.alloc.init; for (const [t, d] of kept) it.setDataForType(d, t); all.addObject(it); }
      pb.writeObjects(all);
    }
  }
  return JSON.stringify(out);
}`;

/** Where a lot of strokes lies: Excalidraw puts the middle of this box under the pointer. */
export function boxOf(parts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of parts) {
    const p = Array.isArray(e.points) && e.points.length ? e.points : [[0, 0], [e.width ?? 0, e.height ?? 0]];
    for (const [px, py] of p) { x0 = Math.min(x0, e.x + px); y0 = Math.min(y0, e.y + py); x1 = Math.max(x1, e.x + px); y1 = Math.max(y1, e.y + py); }
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

/** Excalidraw's page keeps about 5 million characters; a drawing has 1.2 to 2 million (31 Dec 2026). Past that it saves no change any more, the user's own neither. */
export const tooFull = (size) => size > 5_000_000;

const KEYS = { copy: "cmd+c", paste: "cmd+v", all: "cmd+a", out: "escape", remove: "backspace", pen: "p", hand: "v" };
const lostTo = (e) => /front-lost:([^:]*):/.exec(e?.message ?? "");

/** One whiteboard in one tab. `post(arg)` does the steps (above); everything else is arithmetic (sheet.js). */
export class Sheet {
  constructor({ post = (arg) => jxa(JXA, [JSON.stringify(arg)], { timeout: 60_000 }), layout = readLayout, show = showTab, seen = seenTab, script = applescript, wait = pause, folder, log = () => {} } = {}) {
    Object.assign(this, { post, layout, show, seen, script, wait, folder, log, win: null, now: null, marks: 0, way: 1 });
  }

  async steps(steps, more = {}) {
    this.keys ??= await this.layout().then((l) => ({ ...Object.fromEntries(Object.entries(KEYS).map(([n, s]) => [n, parseKey(s, l)])), full: [82, 0x100000], smaller: [78, 0x100000] })); // the 0 and the minus of the number pad: the same on every layout
    return JSON.parse(String(await this.post({ app: SAFARI, keys: this.keys, pace: PACE, steps, ...more })) || "[]");
  }
  get area() { return areaOf(this.win); }
  get middle() { const a = this.area; return { X: Math.round(a.X + a.W / 2), Y: Math.round(a.Y + a.H / 2) }; }

  /** The tab is in front and its page answers. Throws when Safari or the page cannot be used: then Jarvis draws on a board of its own. */
  async open() {
    const t = await this.show();
    if (!t) throw new Error("no whiteboard in Safari");
    this.win = t.win; this.opened = t.opened;
    if (zoomFor(USUAL, this.area) < SMALL) await this.widen();
    const end = Date.now() + LOAD_MS;
    if (t.opened) while (Date.now() < end && !(await named(this.script).catch(() => false))) await this.wait(200);
    await this.still();
    for (let n = 0; ; n++) {
      // A tab just opened may still have its keys in the address: a click gives them to the page. In a tab that was there, only when nothing answers.
      if (t.opened ? n % 3 === 0 : n === 2) await this.steps([["key", "out"], ["click", this.middle.X, this.middle.Y], ["key", "out"]]);
      if (await this.look()) return this;
      if (Date.now() > end) throw new Error("the whiteboard in Safari did not answer");
      await this.wait(250);
    }
  }
  /** The first Escape ends Safari's full screen: then the window gets its usual size, and only that one counts. */
  async still() {
    await this.steps([["key", "out"], ["wait", 0.1]]);
    for (let n = 0; n < 4; n++) {
      const win = await this.seen({ script: this.script });
      if (!win || ["x", "y", "w", "h"].every((k) => win[k] === this.win[k])) return;
      this.win = win; await this.wait(700);
    }
  }
  /** A small window grows to the screen: in it a drawing would be too small to see. */
  async widen() {
    const s = JSON.parse(String(await this.post({ screen: this.win })) || "null");
    if (!s || (s[2] - s[0]) * (s[3] - s[1]) <= this.win.w * this.win.h) return;
    this.win = box(await this.script(`tell application "Safari"\nset bounds of window 1 to {${s.map(Math.round).join(", ")}}\ndelay 0.3\nreturn bounds of window 1\nend tell`, { timeout: LOOK_MS })) ?? this.win;
  }

  /** Where the page stands now, measured with two marks; null when the page did not take them. */
  async look() {
    const { X, Y } = this.middle, d = Math.round(Math.min(this.area.W, this.area.H) * 0.3), id = () => `jarvis-mark-${++this.marks}`;
    const [a, b] = await this.steps([["key", "out"], ["probe", X - d, Y - d, id()], ["probe", X + d, Y + d, id()], ["key", "out"]]);
    this.now = a && b ? viewOf(a, b) : null;
    return this.now;
  }
  /** The same for a page that is still painting a full whiteboard: it is asked again until it answers. */
  async sure() {
    for (const end = Date.now() + BUSY_MS; ;) {
      if (await this.look()) return this.now;
      if (Date.now() > end) throw new Error("the whiteboard in Safari did not answer");
      await this.wait(400);
    }
  }
  /** What lies on the whiteboard (sheet.js, gistOf). */
  async read() {
    const [g] = await this.steps([["key", "out"], ["key", "all"], ["copy", 30], ["key", "out"]]);
    if (g) return g;
    // Nothing came: the board is empty, or the page was slow. A mark tells which: with it there is always something to copy.
    const { X, Y } = this.middle, id = `jarvis-mark-${++this.marks}`;
    const [mark, all] = await this.steps([["key", "out"], ["probe", X, Y, id, 1], ["key", "all"], ["copy", 100]]);
    if (!mark || !all) throw new Error("the whiteboard in Safari did not answer");
    if (all.count === 1) await this.steps([["drop", id, 1]]);
    await this.steps([["key", "out"]]);
    const probes = all.probes.filter((p) => p.id !== id);
    return { ...all, count: all.count - 1, size: all.count === 1 ? 0 : all.size, probes };
  }

  /**
   * One smooth movement to where `place` lies in the middle, as large as fits. Returns the view, measured.
   * A page full of strokes paints slower than the wheel turns, and Safari then adds the waiting turns up into one. Sliding survives that, zooming does not:
   * the page zooms a tenth at most for each, or even the wrong way (1 Jan 2027: 84 % became 113 % instead of 38 %). So after a miss the wheel turns
   * slower, also for the next drawings, and after the second the page zooms by its own keys, which are never added up, and only slides by the wheel.
   */
  async go(place, steps = 40) {
    const at = this.middle;
    let to = viewFor(place, this.area);
    if (!this.now) await this.sure();
    for (let n = 0; n < TRIES; n++) {
      // Larger than full size the page does not follow the wheel evenly (1 Jan 2027: it went from 133 % to 181 % instead of to 82 %), so it goes to full size
      // by its own key first.
      if (n >= BY_KEYS) to = await this.byKeys(place, at);
      else if (this.now.k > 1.005 && to.k < this.now.k) { await this.steps([["key", "out"], ["to", at.X, at.Y], ["key", "full"], ["wait", 0.15]]); await this.sure(); }
      const from = this.now, { turns, view } = glide(from, to, at, Math.min(n ? 12 : steps, Math.max(12, Math.round(GLIDE_S / speed.pace))));
      if (!turns.length) return from;
      await this.steps([["key", "out"], ["to", at.X, at.Y], ...turns.map(([x, y, zoom]) => ["turn", x * this.way, y * this.way, zoom ? 1 : 0]), ["wait", 0.12]], { pace: speed.pace });
      const got = await this.sure();
      // A Mac on which the wheel counts the other way round shows it here: the page went away from the place instead of to it.
      const off = (v) => Math.hypot((v.sx - view.sx) * view.k, (v.sy - view.sy) * view.k) + Math.abs(v.k - view.k) * 1000;
      const say = (v) => `${Math.round(v.k * 100)}% ${Math.round(v.sx)},${Math.round(v.sy)}`;
      if (off(got) >= NEAR * 2) this.log(`moving, try ${n + 1}: from ${say(from)}, meant ${say(view)}, got ${say(got)}, wheel ${this.way}, turns ${turns.length}, pace ${speed.pace}`);
      // Only a clear step the wrong way counts, and never once it has come right: a page too busy to have moved yet looks the same by a hair
      // (1 Jan 2027: the whiteboard then zoomed in on the new drawing instead of showing them all).
      if (off(got) < NEAR * 2) { this.proven = true; return got; }
      if (!this.proven && wentBack(from, view, got)) this.way = -this.way;
      else speed.pace = Math.min(SLOWEST, speed.pace * 3);
    }
    // Close enough to draw there; anything else would paint across the page and its bars, so nothing is painted.
    if (Math.abs(this.now.k - to.k) > 0.03 || Math.hypot(this.now.sx - to.sx, this.now.sy - to.sy) * to.k > ASTRAY) throw new Error("the whiteboard in Safari did not go to its place");
    return this.now;
  }
  /** The zoom by the page's own keys, in tenths, so that `place` fits. Returns where the page has to slide to. */
  async byKeys(place, at) {
    const tenths = Math.min(9, Math.ceil((1 - zoomFor(place, this.area)) * 10 - 1e-6));
    await this.steps([["key", "out"], ["to", at.X, at.Y], ["key", "full"], ["wait", 0.15], ...Array.from({ length: tenths }, () => ["key", "smaller"]), ["wait", 0.15]]);
    return viewFor(place, this.area, (await this.sure()).k);
  }

  /**
   * The whole drawing comes in, once. `parts`: Excalidraw's own, `at`: where on the whiteboard the middle of their box belongs. Their first one carries
   * the name of this `lot`, so that the page itself can be asked whether it is there: it is never laid twice, and never believed to be there when it is
   * not. Returns how long the board's text is now.
   */
  async lay(parts, at, before = 0, lot = `lot-${++this.marks}`) {
    const first = { ...parts[0], customData: { ...parts[0].customData, jarvis: { ...parts[0].customData?.jarvis, lot } } }, list = [first, ...parts.slice(1)];
    const dir = this.folder ?? mkdtempSync(join(tmpdir(), "jarvis-tab-")), file = join(dir, "parts.json"), text = JSON.stringify({ type: "excalidraw/clipboard", elements: list, files: {} });
    const X = Math.round((at.x + this.now.sx) * this.now.k), Y = Math.round((at.y + this.now.sy) * this.now.k), middle = boxOf(list);
    const mine = (g) => g?.lots?.find((l) => l.id === lot), own = mine(gistOf(text)), wish = { x: own.x + at.x - middle.x, y: own.y + at.y - middle.y };
    try {
      writeFileSync(file, text);
      for (let n = 0; n < 3; n++) {
        let [g] = await this.steps([["key", "out"], ["to", X, Y], ["paste", file], ["wait", 0.3], ["copy", 60]]);
        for (let i = 0; i < 8 && !mine(g); i++) { await this.wait(250); [g] = await this.steps([["copy", 30]]); }
        const marked = g?.count === list.length && mine(g), there = marked || mine(await this.read());
        if (!there) continue; // the page itself says that it is not there
        const off = Math.hypot(there.x - wish.x, there.y - wish.y) * this.now.k;
        // The user's hand moved the pointer just then: it lies beside its place, so it is taken away and laid again.
        if (off > OFF && marked && n < 2 && (await this.steps([["drop", lot, list.length]]))[0]) continue;
        if (off > OFF) this.log(`drawing: it lies ${Math.round(off)} points beside its place`);
        await this.steps([["key", "out"]]);
        return before + text.length;
      }
      throw new Error("the tab did not take the drawing");
    } finally { if (!this.folder) rmSync(dir, { recursive: true, force: true }); }
  }
  /** The pen is the chosen tool while Jarvis draws, so its panel is seen; afterwards the arrow, so that the user can take every part. */
  async tool(name) { await this.steps([["key", "out"], ["key", name]]); }

  /** Does `work`; when the user looks at something else meanwhile, it waits for them, then brings the tab forward, and does it again. */
  async steady(work, signal) {
    for (let n = 0; ; n++) {
      try { return await work(); } catch (e) {
        const other = lostTo(e);
        if (!other || n >= 3 || signal?.aborted) throw other ? new Error(`another app (${other[1] || "?"}) came to the front; the drawing in the tab stopped`) : e;
        this.lost?.(); // what lies over the page goes away with it
        await this.back(signal);
      }
    }
  }
  /** Seconds since the last key. */
  async idle() { const s = JSON.parse(String(await this.post({ idle: true })) || "null"); return typeof s === "number" ? s : Infinity; }
  /** The whiteboard is in front again: by the user, or after a while by Jarvis. The page may have moved meanwhile. */
  async back(signal) {
    const end = Date.now() + AWAY_MS;
    let win = await this.seen({ script: this.script });
    while (!win && Date.now() < end && !signal?.aborted) { await this.wait(700); win = await this.seen({ script: this.script }); }
    for (const late = Date.now() + AWAY_MS; !win && Date.now() < late && !signal?.aborted && (await this.idle()) < QUIET_S;) await this.wait(500); // not in the middle of a word
    if (!win) { const t = await this.show(); if (!t) throw new Error("the tab with the whiteboard is gone"); win = t.win; await this.wait(400); }
    this.win = win; this.now = null;
    await this.look();
  }
}
