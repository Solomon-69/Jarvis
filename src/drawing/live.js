// A drawing on the user's own whiteboard: the Excalidraw page in a tab of Safari (tab.js). The strokes are made on a board out of sight and shown live,
// on a sheet that lies exactly on the free place they will have there; at the end the page gets the whole drawing in one go, underneath, and the sheet
// is taken away. So the last stroke stays where it is: same place, same size (Solomon, 1 Jan 2027). Nothing that lies there already is touched.
import { around, isFree, onScreen, slotFor } from "./sheet.js";
import { boxOf, tooFull } from "./tab.js";

const WATCH_MS = 900, PARTS_MS = 20_000, SIZE_MS = 60_000, SAME = 0.01, QUIET_MS = 600;
const within = (p, ms) => Promise.race([p, new Promise((ok) => setTimeout(ok, ms, null).unref?.())]);
/** The page paints everything again at every turn of the wheel: 10,000 strokes take it a tenth of a second (measured 1 Jan 2027), so a full one glides in fewer. */
const pace = (strokes = 0) => Math.max(14, Math.min(40, Math.round(160_000 / Math.max(1, strokes))));
/** The page says that it has the drawing before Safari shows it: with 2,450 strokes there was nothing to be seen 0.25 s later (1 Jan 2027). Until then the sheet stays. */
export const shown = (strokes = 0) => Math.min(1800, Math.round(300 + strokes * 0.5));
let names = 0;

export class Live {
  constructor({ sheet, board, signal, log = () => {}, watch = WATCH_MS }) {
    Object.assign(this, { sheet, board, signal, log, every: watch, id: `${Date.now().toString(36)}-${++names}`, laid: 0, slot: null, ground: null, seen: false, last: Promise.resolve() });
    sheet.lost = () => this.cover(false);
  }
  /** One thing at a time on the page. */
  turn(work) { const next = this.last.then(work); this.last = next.catch(() => {}); return next; }

  /** The tab stands in front, what lies on it is known, the pen is taken. False when Safari cannot be used. Done while the photo is looked for. */
  ready() {
    return this.turn(async () => {
      await this.sheet.steady(() => this.sheet.open(), this.signal);
      this.there = await this.sheet.steady(() => this.sheet.read(), this.signal);
      await this.sheet.steady(() => this.sheet.tool("pen"), this.signal);
      this.log(`drawing: in Safari's tab${this.sheet.opened ? ", newly opened" : ""}; ${this.there.drawings.length} drawings there`);
      return true;
    }).catch((e) => { this.log(`drawing: not in Safari: ${e.message}`); return false; });
  }

  /** The picture's size is known: its place beside the others comes into view, and the sheet lies down on it. */
  async begin() {
    const size = await within(this.board.next("size", "closed", "error"), SIZE_MS);
    if (size?.event !== "size") return;
    this.slot = slotFor(this.there, { w: size.w, h: size.h });
    await this.turn(async () => { await this.show(); await this.sheet.steady(() => this.sheet.tool("pen"), this.signal); }); // measuring leaves the arrow chosen
    this.watch();
  }
  async show() {
    await this.sheet.steady(() => this.sheet.go(this.slot, pace(this.there.count)), this.signal);
    this.place();
  }
  place() {
    const { X, Y } = onScreen(this.sheet.now, this.slot);
    this.board.tell({ place: { x: X, y: Y, zoom: this.sheet.now.k } });
    this.seen = true;
  }
  cover(on) { if (this.seen !== on) this.board.tell({ cover: on }); this.seen = on; }

  /** The user scrolls, zooms or clicks on the page while it is painted: the sheet goes away at once, and lies down again when their hand rests. */
  async listen() {
    if (this.listening) return;
    this.listening = true;
    while (!this.board.closed) {
      if ((await this.board.next("touched")).event !== "touched") continue;
      this.touched = Date.now(); this.stirred = true;
      if (this.timer) this.cover(false);
    }
  }
  /** While it is painted: the user looks at something else, and the sheet goes away with the page; it comes back with it. */
  watch() {
    clearInterval(this.timer);
    void this.listen();
    let busy = false;
    this.timer = setInterval(() => {
      if (this.board.closed) return this.rest();
      if (busy || Date.now() - (this.touched ?? 0) < QUIET_MS) return;
      busy = true;
      void this.turn(async () => {
        if (!this.timer) return;
        const win = await this.sheet.seen({ script: this.sheet.script }), was = this.sheet.win;
        if (!this.timer) return;
        if (!win) return this.cover(false);
        if (this.seen && ["x", "y", "w", "h"].every((k) => win[k] === was[k])) return;
        this.cover(false);
        this.sheet.win = win; this.stirred = true;
        const since = this.touched;
        if (await this.sheet.look()) { await this.sheet.tool("pen"); if (this.touched === since) this.place(); }
      }).catch((e) => this.log(`drawing: ${e.message}`)).finally(() => { busy = false; });
    }, this.every);
    this.timer.unref?.();
  }
  rest() { clearInterval(this.timer); this.timer = null; }

  /** What was painted since the last time goes onto the page, and the sheet away. */
  settle() {
    this.rest();
    return this.turn(async () => {
      if (!this.slot || this.board.closed) return;
      const parts = await this.parts();
      let tries = 0;
      const lot = `${this.id}-${this.laid}`;
      if (parts.length && !this.laid && this.stirred) await this.make();
      const had = this.held ?? this.there.count;
      if (parts.length) await this.sheet.steady(async () => {
        // Nobody touched the page: it stands where it was measured, and a second mark would only make its panel flash.
        if ((tries || this.stirred || !this.sheet.now) && !(await this.sheet.look())) await this.sheet.open();
        if (tries++ && (await this.sheet.read()).lots.some((l) => l.id === lot)) return; // it came in just before something else came to the front
        this.place(); // the user may have moved the page meanwhile
        const middle = boxOf(parts), at = { x: middle.x + this.slot.x - this.ground.x, y: middle.y + this.slot.y - this.ground.y };
        this.size = await this.sheet.lay(parts, at, this.size ?? this.there.size, lot);
      });
      this.laid += parts.length; this.held = had + parts.length;
      await this.sheet.steady(async () => { await this.sheet.tool("hand"); await this.sheet.wait(shown(this.held)); });
    }).finally(() => this.cover(false));
  }
  /** The user was at work on the page meanwhile: when something lies on the drawing's place now, it gets another one. */
  async make() {
    this.there = await this.sheet.steady(async () => { if (!(await this.sheet.look())) await this.sheet.open(); return this.sheet.read(); });
    if (isFree(this.there, this.slot)) return;
    this.cover(false);
    this.slot = slotFor(this.there, { w: this.slot.w, h: this.slot.h });
    await this.show();
  }
  async parts() {
    const got = this.board.next("parts", "closed");
    this.board.tell({ parts: this.laid });
    const e = await within(got, PARTS_MS);
    if (e?.event !== "parts") throw new Error("the strokes did not come");
    const list = typeof e.parts === "string" ? JSON.parse(e.parts) : e.parts ?? [];
    if (this.laid || !list.length) return list;
    const [ground, ...rest] = list;
    this.ground = { x: ground.x, y: ground.y };
    return [{ ...ground, customData: { ...ground.customData, jarvis: { id: this.id } } }, ...rest];
  }

  /** All drawings of the whiteboard come into view together, in one smooth movement. */
  all() {
    return this.turn(() => this.sheet.steady(async () => {
      const boxes = [...this.there.drawings, this.slot];
      if (boxes.length > 1) await this.sheet.go(around(boxes), pace(this.held));
    }));
  }
  get full() { return tooFull(this.size ?? 0); }

  /** "Give him a hat": the drawing as it lies there now, for the user may have moved it. Returns why not, or null. */
  again() {
    return this.turn(async () => {
      await this.sheet.steady(() => this.sheet.open());
      const now = await this.sheet.steady(() => this.sheet.read()), mine = now.drawings.find((d) => d.id === this.id);
      if (!mine) return "that drawing is not on the whiteboard any more; ask me to draw it again";
      if (Math.abs(mine.w / this.slot.w - 1) > SAME || Math.abs(mine.h / this.slot.h - 1) > SAME) return "that drawing has another size now, so I can't paint into it; ask me to draw it again";
      this.there = { ...now, drawings: now.drawings.filter((d) => d !== mine) };
      this.slot = { x: mine.x, y: mine.y, w: mine.w, h: mine.h };
      this.size = now.size; this.held = now.count;
      await this.sheet.steady(() => this.sheet.tool("pen"));
      await this.show();
      return null;
    }).then((why) => { if (!why) this.watch(); return why; });
  }
}
