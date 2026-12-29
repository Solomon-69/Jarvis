// The JXA script behind pen.js: window frames, hit tests, the pointer, and strokes as real mouse events.

const STEP_PT = 3; // drag event spacing along a segment: PencilKit smooths between samples
const EVENT_S = 0.004; // pause between drag events

// mode "frame" (argv[1] = bundle id or name, argv[2] = CGWindowID or "") -> that on-screen window of
// the app (without an id, its largest), or null, with top: no other app's window covers its centre;
// "lift" (argv[1], argv[2]) -> AXRaise on that window (matched by its bounds), AXFrontmost on the app,
// then activates it (activateWithOptions alone is refused while another app, Jarvis's own
// Settings or support window included, stays active: issue #214);
// "hit" (argv[1] = JSON points) -> per point the owner pid of the topmost window there (win) and the
// AX roles from the element there up (a canvas may live in another process, e.g. PaperKitExtension);
// "front" -> {pid, bundle} of the front app; "wait" (argv[1] = bundle id or name) -> whether
// it became the front app within 3 s; "draw" (argv[1] = JSON lines) -> segments drawn; "point"
// -> pointer location; "move" (argv[1] = JSON [x, y]); "raise" (argv[1] = pid) -> activates it.
/** Programs of macOS that only show notices. A password box is none: work must wait for it. */
export const NOTICES = /^com\.apple\.(?:UserNotificationCenter|notificationcenterui|coreservices\.uiagent|accessibility\.universalAccessAuthWarn|controlcenter)$/;

export const JXA = `ObjC.import('AppKit'); ObjC.import('CoreGraphics'); ObjC.import('ApplicationServices');
function front() { $.NSRunLoop.currentRunLoop.runModeBeforeDate($.NSDefaultRunLoopMode, $.NSDate.date); const a = $.NSWorkspace.sharedWorkspace.frontmostApplication; return { pid: a.processIdentifier, bundle: ObjC.unwrap(a.bundleIdentifier), name: ObjC.unwrap(a.localizedName) }; }
// A system notice that took the focus is nobody's work ("Reload this tab" beside a notice was once refused: "that works in a browser only"): then
// the app of the topmost ordinary window counts.
function work() {
  const f = front();
  if (!${NOTICES}.test(f.bundle || '')) return f;
  const list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0))) || [];
  for (const w of list) {
    if (w.kCGWindowLayer !== 0 || !(w.kCGWindowAlpha > 0) || w.kCGWindowBounds.Height < 80) continue;
    const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(w.kCGWindowOwnerPID), bundle = a.isNil() ? '' : ObjC.unwrap(a.bundleIdentifier) || '';
    if (bundle && a.activationPolicy === 0 && !${NOTICES}.test(bundle)) return { pid: a.processIdentifier, bundle, name: ObjC.unwrap(a.localizedName) };
  }
  return f;
}
function post(type, p) { $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent($(), type, { x: p[0], y: p[1] }, $.kCGMouseButtonLeft)); }
function run(argv) {
  const mode = argv[0];
  if (mode === 'front') return JSON.stringify(front());
  if (mode === 'work') return JSON.stringify(work());
  if (mode === 'frame' || mode === 'lift') {
    const want = argv[1].toLowerCase(); const apps = [];
    const all = $.NSWorkspace.sharedWorkspace.runningApplications;
    for (let i = 0; i < all.count; i++) { const a = all.objectAtIndex(i); if ((ObjC.unwrap(a.bundleIdentifier) || '').toLowerCase() === want || (ObjC.unwrap(a.localizedName) || '').toLowerCase() === want) apps.push(a); }
    const pids = apps.map((a) => a.processIdentifier); const id = Number(argv[2] || 0);
    const cg = (opt) => ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(opt, 0))) || [];
    if (mode === 'lift') {
      const t = id ? cg($.kCGWindowListExcludeDesktopElements).find((w) => w.kCGWindowNumber === id) : null;
      const nums = (v) => (ObjC.unwrap(ObjC.castRefToObject(v).description).match(/-?\\d+(\\.\\d+)?/g) || []).slice(-2).map(Number);
      for (const pid of pids) {
        const ax = $.AXUIElementCreateApplication(pid); $.AXUIElementSetAttributeValue(ax, $('AXFrontmost'), $.kCFBooleanTrue);
        const r = Ref(); if ($.AXUIElementCopyAttributeValue(ax, $('AXWindows'), r) !== 0) continue;
        const W = ObjC.castRefToObject(r[0]); let best = null, area = 0, exact = null;
        for (let i = 0; i < W.count; i++) {
          const w = W.objectAtIndex(i); const z = Ref(), o = Ref();
          if ($.AXUIElementCopyAttributeValue(w, $('AXSize'), z) !== 0) continue;
          const n = nums(z[0]);
          if (n.length === 2 && n[0] * n[1] > area) { area = n[0] * n[1]; best = w; }
          if (t && $.AXUIElementCopyAttributeValue(w, $('AXPosition'), o) === 0) {
            const p = nums(o[0]); const b = t.kCGWindowBounds;
            if ([p[0] - b.X, p[1] - b.Y, n[0] - b.Width, n[1] - b.Height].every((d) => Math.abs(d) < 2)) exact = w;
          }
        }
        best = exact || best;
        if (best) $.AXUIElementPerformAction(best, $('AXRaise'));
      }
      for (const a of apps) a.activateWithOptions(3);
      return 'ok';
    }
    const list = cg($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements).filter((w) => w.kCGWindowLayer === 0 && w.kCGWindowAlpha > 0);
    const own = list.filter((w) => pids.includes(w.kCGWindowOwnerPID));
    const mine = id ? own.find((w) => w.kCGWindowNumber === id)
      : own.sort((a, b) => b.kCGWindowBounds.Width * b.kCGWindowBounds.Height - a.kCGWindowBounds.Width * a.kCGWindowBounds.Height)[0];
    if (!mine) return 'null';
    const b = mine.kCGWindowBounds; const cx = b.X + b.Width / 2, cy = b.Y + b.Height / 2;
    // A window that covers a whole display exactly is an overlay (another tool's click-through layer), not a cover.
    const S = $.NSScreen.screens; const H0 = S.objectAtIndex(0).frame.size.height; const scr = [];
    for (let i = 0; i < S.count; i++) { const r = S.objectAtIndex(i).frame; scr.push([r.origin.x, H0 - r.origin.y - r.size.height, r.size.width, r.size.height]); }
    const overlay = (w) => { const o = w.kCGWindowBounds; return scr.some((r) => [o.X, o.Y, o.Width, o.Height].every((v, k) => Math.abs(v - r[k]) < 1)); };
    const above = list.slice(0, list.indexOf(mine)).filter((w) => !pids.includes(w.kCGWindowOwnerPID) && !overlay(w)).some((w) => {
      const o = w.kCGWindowBounds; return cx >= o.X && cx < o.X + o.Width && cy >= o.Y && cy < o.Y + o.Height;
    });
    return JSON.stringify({ x: b.X, y: b.Y, width: b.Width, height: b.Height, top: !above, pid: mine.kCGWindowOwnerPID, id: mine.kCGWindowNumber });
  }
  if (mode === 'hit') {
    const sys = $.AXUIElementCreateSystemWide(); const out = [];
    const wins = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0))).filter((w) => w.kCGWindowLayer === 0 && w.kCGWindowAlpha > 0);
    const owner = (p) => { const w = wins.find((w) => { const b = w.kCGWindowBounds; return p[0] >= b.X && p[0] < b.X + b.Width && p[1] >= b.Y && p[1] < b.Y + b.Height; }); return w ? w.kCGWindowOwnerPID : 0; };
    const attr = (el, n) => { const r = Ref(); return $.AXUIElementCopyAttributeValue(el, $(n), r) === 0 ? r[0] : null; };
    const role = (el) => { const v = attr(el, 'AXRole'); return v ? ObjC.unwrap(ObjC.castRefToObject(v)) : ''; };
    const words = (el) => { const v = attr(el, 'AXValue'); const u = v ? ObjC.unwrap(ObjC.castRefToObject(v)) : ''; return typeof u === 'string' ? u.replace(/[\\s\\uFFFC]/g, '').length : 0; };
    for (const p of JSON.parse(argv[1])) {
      const r = Ref();
      if ($.AXUIElementCopyElementAtPosition(sys, p[0], p[1], r) !== 0) { out.push({ win: owner(p), roles: [] }); continue; }
      const roles = []; let el = r[0]; const text = role(r[0]) === 'AXTextArea' ? words(r[0]) : 0;
      for (let d = 0; el && d < 10; d++) { roles.push(role(el)); const up = attr(el, 'AXParent'); el = up ? ObjC.castRefToObject(up) : null; }
      out.push({ win: owner(p), roles, text });
    }
    return JSON.stringify(out);
  }
  if (mode === 'point') { const at = $.CGEventGetLocation($.CGEventCreate($())); return JSON.stringify([at.x, at.y]); }
  if (mode === 'move') { post($.kCGEventMouseMoved, JSON.parse(argv[1])); return 'ok'; }
  if (mode === 'raise') {
    const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(argv[1]));
    return String(a.isNil() ? false : a.activateWithOptions(0));
  }
  if (mode === 'wait') {
    const want = argv[1].toLowerCase();
    for (let i = 0; i < 60; i++) {
      const f = front();
      if ((f.bundle || '').toLowerCase() === want || (f.name || '').toLowerCase() === want) return 'true';
      delay(0.05);
    }
    return 'false';
  }
  let n = 0;
  for (const line of JSON.parse(argv[1])) {
    post($.kCGEventMouseMoved, line[0]); delay(0.05);
    post($.kCGEventLeftMouseDown, line[0]); delay(0.05);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / ${STEP_PT}));
      for (let j = 1; j <= k; j++) { post($.kCGEventLeftMouseDragged, [a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); delay(${EVENT_S}); }
      n++;
    }
    post($.kCGEventLeftMouseUp, line[line.length - 1]); delay(0.15); // a quicker next press joins or drops
  }
  return String(n);
}`;
