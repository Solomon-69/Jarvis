// A game that shows a row of lights and wants it repeated, from its start button to the goal: {play: "pattern", until: "row 8"}. The board is found
// by what it is and brought into view (board.js); when that is not certain, Claude names the place. A start that shows no light is made once more, and
// then once from a page loaded anew: a game that was begun before and waits for its player shows nothing either (memozor.com writes "PLAY" then, too).
import { Eyes } from "../eyes.js";
import { watch } from "../watch.js";
import { covered, findBoard, frameOf, counterAt, intoView, steady } from "./board.js";
import { gamePage } from "./page.js";
export { findBoard };

const STARTS_MS = 5000, RUNS_MS = 1500, LIGHT_MS = 3000, WAITS_MS = 5 * 60_000;
const BEGIN = /^(?:play|start|play again|jouer|rejouer)$/i, CONSENT = /\b(?:cookies?|consent|personal data|données personnelles|datenschutz)\b/i;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
let waiting = null; // the app and page of a game that was started here and not played to its end

/** What starts the game. Nothing in a frame of its own (an advertisement), unless the game counts in that frame; no "Continue" under a question about consent. */
export function begins(p) {
  const at = counterAt(p.rows), home = at >= 0 ? frameOf(p.rows, at) : -1, own = (e) => e && [-1, home].includes(frameOf(p.rows, p.rows.indexOf(e)));
  const next = p.rows.some((e) => e.text.length > 40 && CONSENT.test(e.text)) ? [] : p.next;
  return [...next, ...p.start, ...p.again, ...p.rows.filter((e) => BEGIN.test(e.text) && !/heading/.test(e.role))].find(own);
}

export async function playPattern(engine, app, step, { signal, on }) {
  const { x } = engine, eyes = new Eyes(x, app, signal);
  const look = async () => { eyes.check(); return gamePage(await x.ax(app)); };
  const byHand = (why) => new Error(`${why}: take a picture, scroll until the whole board is in view, start the game, then {watch: [x, y, width, height of the board], press: true, until: …} in the same act`);
  const start = async (ms) => { for (const end = Date.now() + ms; ; await pause(100)) { const p = await look(); if (begins(p) || Date.now() > end) return p; } };
  const reload = async () => { await on("key", null, null, "Reload"); await x.key(app, "cmd+r"); await pause(300); return start(STARTS_MS); };
  const title = (await x.page?.(app).catch(() => null))?.title ?? "", here = `${app} ${title}`;
  let page = await start(RUNS_MS), fresh = false;
  // A game is still running, or was begun a moment ago and waits: a new one begins with the page.
  if (!begins(page) || (step.again && !page.start.length && page.next.length) || (waiting?.here === here && Date.now() - waiting.at < WAITS_MS)) { page = await reload(); fresh = true; }
  if (!begins(page)) throw byHand("nothing there says start");
  const frame = async (n) => { const f = await x.op("element", { app, index: n }, 2000).catch(() => null); return Number.isFinite(f?.width) ? { x: f.left, y: f.top, width: f.width, height: f.height } : null; };
  const win = await x.op("window", { app }, 2000), find = async () => findBoard(await look(), win, frame);
  const begin = async () => {
    const p = await look(), now = begins(p);
    if (!now) throw byHand("the start button is gone");
    if (await covered(p, now, frame)) throw byHand("an advertisement lies over the start button");
    waiting = { here, at: Date.now() }; await on("click", null, null, now.text); eyes.check(); await x.click(app, now.n);
  };
  let zooms = 0;
  const scroll = (direction, pages) => engine.act(app, { scroll: { direction, pages } }, null, { signal, target: async () => undefined, onStep: (s) => on(s.action, s.point, s.size, s.label) });
  const smaller = async () => { await on("key", null, null, "Zoom out"); await x.key(app, "cmd+-"); zooms++; };
  const view = async () => { const b = await intoView({ find, scroll, smaller, height: win.height }); return b && steady(find); };

  const play = async () => {
    for (let n = 0, begun = false; ; n++) {
      let board = begun ? await find() : await view();
      if (board?.hidden) board = await view(); // it moved while the page was loading
      if (!board && !begun) { // some boards only appear with the game
        await begin(); begun = true;
        for (const end = Date.now() + 600; !board && Date.now() < end; await pause(40)) board = await find();
      }
      if (begun && board?.hidden && !fresh) { await view(); await reload(); fresh = true; begun = false; continue; } // its first light was not to be seen
      if (!board || board.hidden) throw byHand("the board of the game is not certain");
      const size = x.lastSize?.(app), k = size?.width ? size.width / win.width : 1, area = [board.x - win.x, board.y - win.y, board.width, board.height].map((v) => Math.round(v * k));
      try {
        const said = await watch(x, app, { watch: area, press: true, until: step.until, ...(step.times && { times: step.times }) }, { signal, on, begin: begun ? null : begin, lightMs: LIGHT_MS });
        waiting = null; return said;
      } catch (e) {
        if (e.lost) waiting = null;
        if (!e.dark) throw e;
        if (n === 0) { begun = !begins(await look()); continue; } // the press was not taken: once more; or the page goes on by itself (3, 2, 1): only looked at
        if (fresh) throw Object.assign(e, { message: `${e.message} (started again, also after loading the page anew)` });
        await reload(); fresh = true; begun = false;
      }
    }
  };
  try { return await play(); } finally { for (; zooms > 0; zooms--) await x.key(app, "cmd+=").catch(() => {}); }
}
