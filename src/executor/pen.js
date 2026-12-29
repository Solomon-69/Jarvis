// Foreground drawing with the real mouse. A background drag from the computer-use runtime reaches
// a PencilKit canvas (Notes drawings and Markup, Freeform) as a tap, so it draws nothing. Here the
// app comes to the front, each polyline is drawn as real HID events (down, many small drags, up)
// posted through CoreGraphics from JXA, then the pointer goes back where it was and the app that
// was in front before is brought back. Posting HID events needs the Accessibility permission the
// service already has. Lines arrive in window frame pixels (the screenshot's space) and become
// screen points only once the window has settled in front: activating an app whose window lives on
// another Space (beside a full-screen app) slides Spaces first, and until then the window is off
// screen or reports a passing frame.
import { openTarget } from "../platform/newest.js";
import { execFile } from "node:child_process";
import { jxa as runJxa } from "../osa/pool.js";
import { resolveApp } from "./app-id.js";
import { toScreen } from "./window.js";
import { hands as theHands } from "../hands.js";
import { JXA } from "./pen-jxa.js";

const CHUNK = 6; // polylines per osascript call: an interrupt lands between chunks
const OWN_BUNDLE = "com.solomon.macpilot";
const SETTLE_MS = 4000;
const SETTLE_READS = 3; // equal reads in a row
const AFTER_SETTLE_MS = 250; // the Space slide ends a moment after the frame stops changing
const WARM_MS = 300;
const MIN_PT = 200; // smaller than this, the window is still a Stage Manager thumbnail

const jxa = (...args) => runJxa(JXA, args, { timeout: 120000 }).catch((e) => { throw new Error(`pen: ${e.message}`); });

function open(target) {
  return new Promise((ok, fail) => execFile("open", openTarget(target), { timeout: 15000 }, (e) => (e ? fail(new Error(`open ${target}: ${e.message}`)) : ok())));
}

const onScreenFrame = async (app, id) => JSON.parse(await jxa("frame", app, String(id || "")));

// Controls a stroke must never cross: a drag there selects, reorders or deletes (a note row dragged
// in Notes goes to Recently Deleted). The element at a point and its ancestors are checked.
const NOT_CANVAS = /^AX(Row|Cell|Outline|Table|List|Button|MenuButton|PopUpButton|CheckBox|RadioButton|TextField|SearchField|ComboBox|Toolbar|Menu|MenuBar|MenuItem|Slider|ScrollBar|Splitter|TabGroup)$/;

// Refuses before anything is pressed when a sampled point of a stroke (start, middle, end) is not
// on the app's own window or lies on a control. Just after activation AX can still answer with the
// menu bar, so a failed check is repeated a few times. Returns the samples checked.
export async function checkTargets(lines, pid, hit = async (pts) => JSON.parse(await jxa("hit", JSON.stringify(pts))), { tries = 3, gapMs = 250 } = {}) {
  const pts = lines.flatMap((l) => [l[0], l[Math.floor(l.length / 2)], l[l.length - 1]]).slice(0, 240);
  for (let t = 1; ; t++) {
    try { return verdict(pts, await hit(pts), pid); } catch (e) { if (t >= tries) throw e; }
    await pause(gapMs);
  }
}

function verdict(pts, res, pid) {
  res.forEach((r, i) => {
    const p = pts[i].map((v) => Math.round(v));
    if (r.win !== pid) throw new Error(`point ${p} is not on the app's window`);
    // Round a web page Safari has its tabs (AXTabGroup): only what lies inside the page counts there.
    const page = r.roles.indexOf("AXWebArea"), bad = (page < 0 ? r.roles : r.roles.slice(0, page)).find((x) => NOT_CANVAS.test(x));
    if (bad) throw new Error(`point ${p} is on ${bad} (${r.roles.slice(0, 4).join(" < ")}), not on the canvas`);
    // A text area holding text is a document, not a drawing canvas: a drag there selects or moves text.
    if (r.text > 0) throw new Error(`point ${p} is on a text area with ${r.text} character(s) of text, not on a drawing canvas`);
  });
  return pts.length;
}
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// The app's window `id` (without one, its largest on-screen window) once SETTLE_READS reads 120 ms
// apart agree and it is full size, or null.
export async function settledFrame(app, { id, frameOf = (a) => onScreenFrame(a, id), timeoutMs = SETTLE_MS, after = AFTER_SETTLE_MS } = {}) {
  const same = (a, b) => a && b && ["x", "y", "width", "height"].every((k) => Math.abs(a[k] - b[k]) < 1);
  const end = Date.now() + timeoutMs;
  let last = null;
  let runs = 0;
  while (Date.now() < end) {
    const f = await frameOf(app);
    runs = f && f.top !== false && f.width >= MIN_PT && f.height >= MIN_PT && same(f, last) ? runs + 1 : 0;
    if (runs >= SETTLE_READS - 1) { await pause(after); return f; }
    last = f;
    await pause(120);
  }
  return null;
}

// Bring `app` to the front, draw `lines` (window frame pixels measured on a frame of `size`, taken of
// the window `window`: {id, width, height}), then restore the pointer and the app that was in front.
// Stops between chunks when `signal` aborts. Resolves {segments, frame}. Nothing is pressed when a
// stroke would land off the canvas or the window in front is not the one the screenshot shows.
// `stroke(app, lines)` draws with the helper (Pen.swift), which lets go the moment the person takes the mouse and says how far it got.
export async function drawFront(app, pixelLines, { size, window, signal, stroke, hands = theHands } = {}) {
  const target = await resolveApp(app);
  const id = window?.id;
  const was = JSON.parse(await jxa("front"));
  const pointer = JSON.parse(await jxa("point"));
  const total = pixelLines.reduce((n, l) => n + l.length - 1, 0);
  let done = 0;
  let regained = 0, lost = false, taken = 0;
  try {
    // The app the user already sees needs no bringing up and no settling: three seconds less for every drawing step.
    const seen = stroke && isApp(was, target) ? await onScreenFrame(target, id) : null;
    const frame = seen && seen.top !== false && sameShape(size, seen) ? seen : await bringUp(target, id);
    if (!frame) throw new Error(`${app}'s window${id ? ` ${id} (the one the screenshot shows)` : ""} did not come to the top of the screen; nothing was drawn`);
    const lines = pixelLines.map((l) => l.map((p) => toScreen(p, size, frame)));
    const where = `window ${frame.id ?? "?"} ${frame.width}x${frame.height} pt at (${frame.x}, ${frame.y}), screenshot ${size.width}x${size.height} px`;
    if (!sameShape(size, frame)) throw new Error(`nothing drawn: the window in front is not the one the last screenshot shows (${where}); take a new screenshot of the window to draw in`);
    try { await checkTargets(lines, frame.pid); } catch (e) { throw new Error(`nothing drawn: ${e.message} (${where})`); }
    // The first press after a Space slide can land before the window takes mouse input (only a
    // dot is drawn): hover over the canvas first. The hover also proves the events arrive: macOS
    // drops posted events silently from a process without Accessibility (a LaunchAgent's node).
    // The first events after the service starts can be dropped while macOS settles its decision,
    // so the hover is tried three times.
    let at = null;
    for (let t = 0; t < 3 && !stroke; t++) {
      if (t) await pause(500);
      await jxa("move", JSON.stringify(lines[0][0]));
      await pause(WARM_MS);
      at = JSON.parse(await jxa("point"));
      if (Math.hypot(at[0] - lines[0][0][0], at[1] - lines[0][0][1]) <= 2) break;
    }
    if (at && Math.hypot(at[0] - lines[0][0][0], at[1] - lines[0][0][1]) > 2) {
      throw new Error(`nothing drawn: macOS dropped the mouse events because this service process (${process.execPath}) has no Accessibility. Let Jarvis.app host the service (it holds Accessibility and its child processes inherit it), or grant Accessibility to that binary`);
    }
    let i = 0, at0 = frame, now = lines;
    while (i < lines.length) {
      if (signal?.aborted) {
        if (done === 0) throw signal.reason instanceof Error ? signal.reason : new Error("aborted");
        throw new Error(`interrupted after drawing ${done} of ${total} segment(s)`);
      }
      // The person took the mouse: the drawing waits, then goes on with the line it was at, wherever the window is by then.
      const waited = await hands.free(signal).catch(() => 0);
      // Another app can take the front mid-drawing (a launch, a dialog): strokes would land on it.
      if (waited || lost || (!stroke && !(await stillUp(target, at0, id)))) {
        if (!waited && ++regained > MAX_REGAINS) throw new Error(`${app} kept losing the front; stopped after drawing ${done} of ${total} segment(s)`);
        const again = await bringUp(target, id);
        if (!again || !(waited ? sameShape(size, again) : sameFrame(again, at0))) throw new Error(`${app}'s window moved or was covered after ${done} of ${total} segment(s); stopped`);
        at0 = again;
        now = pixelLines.map((l) => l.map((p) => toScreen(p, size, again)));
        lost = false;
      }
      const part = nextLines(now, i, stroke ? STROKE_PT : 0);
      if (!stroke) { done += Number(await jxa("draw", JSON.stringify(part))); i += part.length; continue; }
      const r = await stroke(target, part);
      done += r.segments; i += r.lines;
      if (r.stopped === "hands") { taken++; await pause(HAND_MS); }
      else if (r.stopped) { lost = true; await pause(150); }
    }
    return { segments: done, where: regained ? `${where}; front regained ${regained} time(s)` : where, ...(taken && { taken }) };
  } finally {
    if (!isApp(was, target)) {
      await jxa("move", JSON.stringify(pointer)).catch(() => {});
      await restore(was);
    }
  }
}

const isApp = (f, target) => [f?.bundle, f?.name].some((n) => (n || "").toLowerCase() === String(target).toLowerCase());

const MAX_REGAINS = 3;
const STROKE_PT = 1500; // points drawn per call of the helper: under a second, so a correction by voice is heard between two
const HAND_MS = 60; // the app's own word that a hand is on the mouse arrives within this

/** The lines from `i` on that make up about `most` points, at least one; CHUNK lines without a length. */
export function nextLines(lines, i, most) {
  if (!most) return lines.slice(i, i + CHUNK);
  let sum = 0, j = i;
  do { for (let k = 1; k < lines[j].length; k++) sum += Math.hypot(lines[j][k][0] - lines[j][k - 1][0], lines[j][k][1] - lines[j][k - 1][1]); j++; } while (j < lines.length && sum < most);
  return lines.slice(i, j);
}
export const sameFrame = (a, b) => ["x", "y", "width", "height"].every((k) => Math.abs(a[k] - b[k]) < 1);
// A screenshot of a window keeps its aspect ratio (scale only); another window's frame does not.
export const sameShape = (size, frame) => Math.abs(size.width / size.height - frame.width / frame.height) <= 0.02 * (frame.width / frame.height);

// Raise and activate the app, then wait for its window to settle on top; the frame or null.
export async function bringUp(app, id, { run = jxa, launch = open, resolve = resolveApp, frameOf, after } = {}) {
  const target = await resolve(app);
  await run("lift", target, String(id || ""));
  await launch(target);
  // One more lift: an activation the system refused while another app was busy often goes through
  // a moment later.
  const front = async () => (await run("wait", target)) === "true";
  if (!(await front()) && !(await run("lift", target, String(id || "")), await front())) {
    throw new Error(`${app} did not come to the front; close Jarvis's Settings and support windows, click the app once, then try again`);
  }
  return settledFrame(target, { id, ...(frameOf ? { frameOf } : {}), ...(after != null ? { after } : {}) });
}

// The app is still the front app and its window is still on top where it was.
export async function stillUp(app, frame, id, { run = jxa, resolve = resolveApp, frameOf = onScreenFrame } = {}) {
  const target = await resolve(app);
  const f = JSON.parse(await run("front"));
  const want = target.toLowerCase();
  if ((f.bundle || "").toLowerCase() !== want && (f.name || "").toLowerCase() !== want) return false;
  const now = await frameOf(target, id);
  return !!now && now.top !== false && sameFrame(now, frame);
}

// The app in front before drawing comes back. `activateWithOptions` keeps its windows as they
// were; `open` (a reopen event) is the fallback, never for our own app, which reopens its settings.
export async function restore(was, { run = jxa, launch = open, resolve = resolveApp } = {}) {
  if (!was?.pid) return;
  await run("raise", String(was.pid)).catch(() => {});
  const target = was.bundle || (was.name ? await resolve(was.name) : "");
  const back = target ? await run("wait", target).catch(() => "false") : "false";
  if (back !== "true" && was.bundle && was.bundle !== OWN_BUNDLE) await launch(was.bundle).catch(() => {});
}

// For front-input.js: the app worked in ({pid, bundle, name}; never a system notice that took the focus), the pointer, and moving it back.
export const frontApp = async () => JSON.parse(await jxa("work"));
export const pointerAt = async () => JSON.parse(await jxa("point"));
export const movePointer = (p) => jxa("move", JSON.stringify(p));
