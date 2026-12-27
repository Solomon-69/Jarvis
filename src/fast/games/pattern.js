// A game that shows a row of lights and wants it repeated, from its start button to the goal: {play: "pattern", until: "row 8"}. The board is found
// by what it is, the large picture of the page or the empty place under its score or level; when that is not certain, Claude names the place.
import { Eyes } from "../eyes.js";
import { watch } from "../watch.js";
import { gamePage } from "./page.js";

const LEAST = 150, PICTURES = 8, BARS = 110, MARGIN = 16, SCROLLS = 3, STARTS_MS = 5000, RUNS_MS = 1500;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const COUNTS = /\b(?:level|score|niveau|nivel|stufe|punkte|puntos)\b/i, OTHERS = /\b(?:best|high|highest|record|meilleur)\b/i;

/** The place of the board on the screen, or null; {below}: it goes on so far below the window, and would fit in. `frame(n)`: {x, y, width, height} of an element on the screen. */
export async function findBoard(page, win, frame) {
  const inside = (f) => f.x >= win.x - 2 && f.y >= win.y - 2 && f.x + f.width <= win.x + win.width + 2 && f.y + f.height <= win.y + win.height + 2;
  const at = page.rows.findIndex((e) => e.text.length < 32 && COUNTS.test(e.text) && !OTHERS.test(e.text)), after = page.rows.slice(Math.max(0, at));
  let best = null;
  for (const e of after.filter((r) => /image/.test(r.role)).slice(0, PICTURES)) {
    const f = await frame(e.n);
    if (f && f.width >= LEAST && f.height >= LEAST && f.width / f.height < 2.5 && f.height / f.width < 2.5 && (!best || f.width * f.height > best.width * best.height)) best = f;
  }
  if (best && !inside(best)) { const below = best.y + best.height - win.y - win.height; return below > 0 && best.height + BARS < win.height ? { below } : null; } // cut off, it would lose a light
  if (best) return best;
  const head = at >= 0 ? await frame(page.rows[at].n) : null;
  if (!head) return null;
  let bottom = win.y + win.height;
  for (const e of after.slice(1).filter((r) => r.text)) { const f = await frame(e.n); if (f && f.y >= head.y + head.height + LEAST) { bottom = Math.min(bottom, f.y); break; } }
  const top = head.y + head.height, f = { x: win.x, y: top, width: win.width, height: bottom - top };
  return f.height >= LEAST ? f : null;
}

export async function playPattern(engine, app, step, { signal, on }) {
  const { x } = engine, eyes = new Eyes(x, app, signal);
  const look = async () => { eyes.check(); return gamePage(await x.ax(app)); };
  const byHand = (why) => new Error(`${why}: take a picture, scroll until the whole board is in view, start the game, then {watch: [x, y, width, height of the board], press: true, until: …} in the same act`);
  const begins = (p) => p.next[0] ?? p.start[0] ?? p.again[0] ?? p.rows.find((e) => /^(?:play|start|play again|jouer|rejouer)$/i.test(e.text) && !/heading/.test(e.role));
  const start = async (ms) => { for (const end = Date.now() + ms; ; await pause(100)) { const p = await look(); if (begins(p) || Date.now() > end) return p; } };
  let page = await start(RUNS_MS);
  if (!begins(page) || (step.again && !page.start.length && page.next.length)) { // a game is still running: a new one begins with the page
    await on("key", null, null, "Reload"); await x.key(app, "cmd+r"); await pause(300);
    page = await start(STARTS_MS);
  }
  const way = begins(page);
  if (!way) throw byHand("nothing there says start");
  const frame = async (n) => { const f = await x.op("element", { app, index: n }, 2000).catch(() => null); return Number.isFinite(f?.width) ? { x: f.left, y: f.top, width: f.width, height: f.height } : null; };
  const win = await x.op("window", { app }, 2000), begin = async () => { const now = begins(await look()) ?? way; await on("click", null, null, now.text); eyes.check(); await x.click(app, now.n); };
  let board = await findBoard(page, win, frame), begun = false;
  for (let n = 0; board?.below && n < SCROLLS; n++) {
    await engine.act(app, { scroll: { direction: "down", pages: Math.min(1, (board.below + MARGIN) / win.height) } }, null, { signal, target: async () => undefined, onStep: (s) => on(s.action, s.point, s.size, s.label) });
    await pause(250); board = await findBoard(await look(), win, frame);
  }
  if (board?.below) board = null;
  if (!board) { // some boards only appear with the game
    await begin(); begun = true;
    for (const end = Date.now() + 600; !board && Date.now() < end; await pause(40)) board = await findBoard(await look(), win, frame);
  }
  if (!board) throw byHand("the board of the game is not certain");
  const size = x.lastSize?.(app), k = size?.width ? size.width / win.width : 1, area = [board.x - win.x, board.y - win.y, board.width, board.height].map((v) => Math.round(v * k));
  return watch(x, app, { watch: area, press: true, until: step.until, ...(step.times && { times: step.times }) }, { signal, on, begin: begun ? null : begin });
}
