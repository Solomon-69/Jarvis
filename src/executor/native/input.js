// The base of NativeExecutor that acts on an app: clicks, keys, drags, elements by name and drawing.
import { drawFront } from "../pen.js";
import { clickNote, keyAfterFrontClick } from "../canvas-click.js";
import { platform } from "../../platform/index.js";
import { hands } from "../../hands.js";
import { dragAgain, look } from "../real-drag.js";

const QUICK_MS = 1000;

export class NativeInput {
  async click(app, target, opts = {}) {
    const { button, count, holdMs, modifiers, captureId } = opts;
    if (await this.viaCdp("click", { app, target, button, count, modifiers })) return "ok";
    if (opts.seen && !button && !count && holdMs == null && !modifiers && await this.quickClick(app, target)) return "ok";
    const send = async () => { const r = await this.op("click", { app, target, ...(button && { button }), ...(count && { count }), ...(holdMs != null && { hold_ms: holdMs }), ...(modifiers && { modifiers }), ...(opts.option != null && { option: opts.option }), ...(captureId && { capture_id: captureId }), ...this.measured(app, target) }); return clickNote(r, target); };
    if (!button && !(count > 1) && holdMs == null && !modifiers && await this.tapped(app, target)) return "ok";
    return this.canvasClick && !opts.seen ? this.canvasClick(this, app, target, opts, send) : send(); // seen: the caller looks by itself whether it did anything
  }

  // One of many presses in a row by a step that looks for itself (fast/eyes.js): the helper presses at a point of the last picture and asks
  // the app nothing before it (native Quick.swift): the full way asks a page some fifty questions, and a busy page answers each one late.
  // False: something of the app lies over that place, or its window is gone; nothing was pressed, and the click goes the full way.
  async quickClick(app, target) {
    const place = this.measured(app, target);
    if (platform.name !== "darwin" || !place.window) return false;
    const r = await this.op("click", { app, target, known: true, ...place });
    if (r?.full) return false;
    this.quick = { app, at: Date.now() };
    return true;
  }

  // A click in a small menu hanging from the window the user sees (a colour picker) is a real one: many ignore one sent in the background
  // and only close (Freeform's colours, 2026-12-25). The helper decides, and clicks nothing anywhere else.
  async tapped(app, target) {
    if (platform.name !== "darwin" || !this.taps) return false;
    try {
      await hands.free();
      const w = Array.isArray(target) ? await this.op("window", { app }, 3000) : null, size = w && this.lastSize(app);
      const point = w ? size && [w.x + target[0] * w.width / size.width, w.y + target[1] * w.height / size.height] : (await this.elementCentre(app, target))?.point;
      return !!point && (await this.op("tap", { app, point }, 3000)).tapped === true;
    } catch { return false; }
  }

  async type(app, text) { if (await this.viaCdp("type", { app, text })) return "ok"; await this.op("type", { app, text }, Math.max(this.timeoutMs, 50 * text.length)); return "ok"; }
  /** The whole text at once (native WholeText.swift); false when the app takes only keys. Nothing was changed then. */
  async write(app, text) {
    let r = null;
    try { r = await this.op("write", { app, text }, 6000); } catch { return false; }
    if (r?.partly) throw new Error("only part of the text landed in the box: observe it, then type what is missing");
    return r?.wrote === true;
  }
  async typeTarget(app) { return this.op("typetarget", { app }, 5000); } // where text would go, read without typing (src/chatguard.js)

  async key(app, key, repeat) { if (await this.viaCdp("key", { app, key })) return "ok"; const r = await this.op("key", { app, key, ...(repeat > 1 && { repeat }) }); return repeat > 1 ? (r?.pressed ?? 1) : (this.canvasClick && (await keyAfterFrontClick(this, app, key, r))) || "ok"; }
  /** Different keys in a row, in one call; without this method (another executor) they are pressed one by one. */
  async keys(app, list) { return (await this.op("keys", { app, keys: list }))?.pressed ?? list.length; }
  /** Keys that stay down (native HeldKeys.swift). holdKeys: [{key, at, ms}] in one request; to how long it took. */
  async holdKeys(app, presses) { const last = Math.max(...presses.map((p) => p.at + p.ms)); return (await this.op("hold", { app, presses }, last + this.timeoutMs)).ms; }
  async keysDown(app, keys) { this.holding = true; return (await this.op("keydown", { app, keys })).held; }
  async keysUp(app, keys) { const { held } = await this.op("keyup", { app, ...(keys && { keys }) }); this.holding = held > 0; return held; }
  /** Stop, in the middle of a step: the helper ends what it is doing and lets go of every key. Never waits its turn. */
  halt() { this.holding = false; return this.client.call("halt", {}, { timeoutMs: 2000, launch: false }).catch((e) => { this.log?.(`halt: ${e.message}`); return null; }); }
  async drag(app, from, to, { modifiers } = {}) { if (await this.viaCdp("drag", { app, from, to, modifiers })) return "ok"; await this.op("drag", { app, from, to, ...(modifiers && { modifiers }), ...this.measured(app, from) }); return "ok"; }

  /** For a step that is one drag: a look before it, and the drag once more with the real mouse when it did nothing (real-drag.js). */
  async beforeDrag(app) { return platform.name === "darwin" && !this.cdp && !hands.apart ? look(this, app) : null; }
  async dragAgain(app, from, to, before) { return before ? dragAgain(this, app, from, to, before).catch((e) => { this.log?.(`drag again: ${e.message}`); return false; }) : false; }

  // Polylines: each segment is one background drag. Returns the number of segments drawn.
  async strokes(app, lines) {
    let n = 0;
    for (const l of lines) for (let i = 1; i < l.length; i++) { await this.drag(app, l[i - 1], l[i]); n++; }
    return String(n);
  }

  async scroll(app, target, direction = "down", pages = 1, { captureId } = {}) { if (await this.viaCdp("scroll", { app, target, direction, pages })) return "ok"; await this.op("scroll", { app, target, direction, pages, ...(captureId && { capture_id: captureId }), ...this.measured(app, target) }); return "ok"; }

  // Main window in global screen points, or null (same shape as window.js).
  async windowFrame(app) {
    const w = this.quick?.app === app && Date.now() - this.quick.at < QUICK_MS ? this.windows?.get(app) : null; // between two quick presses it is where they are measured
    if (w) return { x: w.x, y: w.y, width: w.width, height: w.height };
    try {
      const r = await this.op("window", { app }, 5000);
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    } catch {
      return null;
    }
  }

  // Centre of an element in global screen points: `want` is an AX index, {index}, or a parsed AX
  // line ({id, text, label}, axframe.js parseAxLine). Null when the helper cannot find it.
  async elementCentre(app, want) {
    const index = typeof want === "number" ? want : want?.index;
    const args = Number.isInteger(index) ? { app, index } : { app, want: { id: want?.id, text: want?.text } };
    if (args.want && !args.want.id && !args.want.text) return null;
    try {
      const r = await this.op("element", args, 3000);
      return { point: [r.x, r.y], label: want?.label ?? r.label };
    } catch {
      return null;
    }
  }

  // Read an element's live label by exact or prefix match, falling back to the last AX dump's index.
  async elementLabel(app, text) {
    try {
      const r = await this.op("element", { app, want: { text } }, 3000);
      if (r.label && r.label !== text) return r.label;
    } catch { /* not found by its label */ }
    if (!this.dumps.has(app)) await this.ax(app).catch(() => null);
    const keys = [`Description: ${text}`, `Value: ${text}`];
    const line = (this.dumps.get(app) ?? "").split("\n").find((l) => keys.some((k) => l.includes(k)));
    const index = Number(line?.trim().split(" ")[0]);
    if (!Number.isInteger(index)) return null;
    try { return (await this.op("element", { app, index }, 3000)).label ?? null; } catch { return null; }
  }

  // Click the centre of the element whose id or text contains `text` (no tree dump).
  async clickText(app, text) {
    const c = await this.elementCentre(app, { text });
    if (!c) throw new Error(`no element "${text}" in ${app}`);
    return this.clickPoint(app, c.point);
  }
  // clickPoint / dragPoints: global screen points; the window's own point size is the coordinate space.
  async clickPoint(app, point) {
    const w = await this.op("window", { app }, 5000);
    await this.op("click", { app, target: [point[0] - w.x, point[1] - w.y], window: w.windowId, size: { width: w.width, height: w.height } });
    return "ok";
  }
  async dragPoints(app, from, to, { modifiers, ease } = {}) {
    const w = await this.op("window", { app }, 5000);
    const rel = (p) => [p[0] - w.x, p[1] - w.y];
    await this.op("drag", { app, from: rel(from), to: rel(to), window: w.windowId, size: { width: w.width, height: w.height }, ...(modifiers && { modifiers }), ...(ease && { ease }) });
    return "ok";
  }

  // Drawing on a canvas (PencilKit on macOS, Paint on Windows) needs real mouse input in the foreground,
  // which the helper never does: pen.js / pen-win.js draw (the one place that takes the front), in
  // pixels of the last frame captured.
  /** The emoji picker floats over every window and swallows what is drawn under it: Escape closes it. */
  async closeEmoji() {
    try {
      const { windows = [] } = await this.client.call("owners", {}, { timeoutMs: 2000 });
      if (windows.some((w) => /character|emoji/i.test(w))) await this.client.call("systemkey", { code: 53, mods: [] }, { timeoutMs: 2000 });
    } catch { /* looked at again on the picture */ }
  }

  async drawFront(app, lines, signal) {
    if (!this.canDraw) throw new Error("drawing is not available on this platform; nothing was drawn");
    if (!this.lastSize(app)) await this.frame(app);
    const size = this.lastSize(app);
    if (!size) throw new Error(`no window of ${app} to draw in`);
    await this.reset();
    if (platform.name === "darwin") await this.closeEmoji();
    // The window the model saw: a second window (a note opened on its own) is drawn in, not the largest.
    return this.pen(app, lines, { size, window: this.windows.get(app) ?? (await this.windowFrame(app)), signal,
      ...(platform.name === "darwin" && { stroke: (a, l) => this.client.call("draw", { app: a, lines: l }, { timeoutMs: 60000 }) }) });
  }
}
