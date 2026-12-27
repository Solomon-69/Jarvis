// The board of a game that lights up, found by what it is and brought into view. How far a page moves is seen, not reckoned: Safari takes "a page" as a
// part of the whole document, so on a long page half a screen became a screen and a fifth (memozor.com, 27 Dec 2026: the board went out at the top,
// the game was started unseen and waited for its player). So every scroll is measured, and the next one corrects it, up or down.
const LEAST = 150, PICTURES = 8, TOP = 52, BARS = 110, COVER = 120, GAP = 16, SCROLLS = 6, ZOOMS = 3, STILL_MS = 1500;
const COUNTS = /\b(?:level|score|niveau|nivel|stufe|punkte|puntos)\b/i, OTHERS = /\b(?:best|high|highest|record|meilleur)\b/i, WEB = /^(?:html content|web area)$/;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const counterAt = (rows) => rows.findIndex((e) => e.text.length < 32 && COUNTS.test(e.text) && !OTHERS.test(e.text));

/** The frame inside the page (an advertisement, a game from elsewhere) in which row `i` stands, or -1 for the page itself. */
export function frameOf(rows, i) {
  for (let k = i - 1, depth = rows[i].depth; k >= 0; k--) if (rows[k].depth < depth) { if (WEB.test(rows[k].role)) return k; depth = rows[k].depth; }
  return -1;
}

/** May `e` belong to the game? Not in a frame of its own (an advertisement), unless the game counts in that frame. */
export function ofGame(page, e) {
  const at = counterAt(page.rows), home = at >= 0 ? frameOf(page.rows, at) : -1;
  return [-1, home].includes(frameOf(page.rows, page.rows.indexOf(e)));
}

/** Does another frame of the page, as an advertisement at its lower end, lie over the middle of `e`? A press there would go to the advertisement. */
export async function covered(page, e, frame) {
  const own = frameOf(page.rows, page.rows.indexOf(e)), lids = page.rows.filter((r, i) => WEB.test(r.role) && i !== own).slice(0, 12);
  const f = lids.length ? await frame(e.n) : null, x = f && f.x + f.width / 2, y = f && f.y + f.height / 2;
  for (const r of f ? lids : []) { const l = await frame(r.n); if (l && l.width > 0 && x >= l.x && x <= l.x + l.width && y >= l.y && y <= l.y + l.height) return true; }
  return false;
}

/** The place of the board on the screen, or null. `off`: how far the page has to go down (up when negative) until all of it is in view; `tall`: it is
 * higher than the window has room for. `frame(n)`: {x, y, width, height} of an element on the screen. */
export async function findBoard(page, win, frame) {
  const at = counterAt(page.rows), after = page.rows.slice(Math.max(0, at)), end = win.y + win.height;
  let best = null;
  for (const e of after.filter((r) => /image/.test(r.role)).slice(0, PICTURES)) {
    const f = await frame(e.n);
    if (f && f.width >= LEAST && f.height >= LEAST && f.width / f.height < 2.5 && f.height / f.width < 2.5 && (!best || f.width * f.height > best.width * best.height)) best = f;
  }
  if (best) {
    if (best.x < win.x - 2 || best.x + best.width > win.x + win.width + 2) return null; // cut off at a side, it would lose a light
    const hidden = best.y < win.y + TOP || best.y + best.height > end + 2, low = best.y + best.height > end - COVER && best.y > win.y + BARS + GAP; // a banner may lie over the lower end
    return { ...best, ...((hidden || low) && { off: Math.round(best.y - win.y - BARS) || 1 }), ...(hidden && { hidden }), ...(best.height + BARS > win.height && { tall: true }) };
  }
  const head = at >= 0 ? await frame(page.rows[at].n) : null;
  if (!head) return null;
  let bottom = end;
  for (const e of after.slice(1).filter((r) => r.text)) { const f = await frame(e.n); if (f && f.y >= head.y + head.height + LEAST) { bottom = Math.min(bottom, f.y); break; } }
  const top = head.y + head.height, f = { x: win.x, y: top, width: win.width, height: bottom - top };
  return f.height >= LEAST && top >= win.y ? f : null;
}

/** Brings the board into view: `find()` looks for it, `scroll(direction, pages)` and `smaller()` move the page. Null when it cannot be seen whole. */
export async function intoView({ find, scroll, smaller, height, wait = pause }) {
  let perPage = height, zooms = 0, stuck = 0, b = await find();
  for (let n = 0; b?.off && n < SCROLLS + ZOOMS; n++) {
    if (b.tall) {
      if (zooms++ >= ZOOMS) return null;
      await smaller(); await wait(300);
      const now = await find();
      if (now && now.height > b.height - 4) return null; // the page does not get smaller
      b = now; continue;
    }
    const down = b.off > 0, pages = Math.min(1, Math.max(0.01, Math.abs(b.off) / perPage));
    await scroll(down ? "down" : "up", pages); await wait(250);
    const now = await find(), moved = now ? (down ? b.y - now.y : now.y - b.y) : 0;
    if (moved > 4) { perPage = moved / pages; stuck = 0; } else if (++stuck > 1) { b = now; break; } // the page ends here
    b = now;
  }
  return b && !b.hidden ? b : null;
}

/** The board once it stays where it is: a page that is still loading moves it (an advertisement comes in above it). */
export async function steady(find, now = Date.now) {
  let b = await find();
  for (const end = now() + STILL_MS; b && now() < end; ) {
    await pause(150);
    const next = await find();
    if (next && Math.abs(next.y - b.y) < 3 && Math.abs(next.height - b.height) < 3) return next;
    b = next;
  }
  return b;
}
