// Several photos on one slide. Which layout they get depends on their shapes: the one in which they come out largest. Photos of one row have one height,
// a little may be cut off at the edges (never more than a quarter, never squeezed), and the words stand right under each photo.
import { heightOf } from "./fit.js";

const GAP = 22, CUT = 0.25, UNDER = 7, SIZE = 12.5, STEPS = [0, 18, 34, 50];
const sum = (all) => all.reduce((a, b) => a + b, 0);
const widest = (as, most) => (sum(as) * most) / (1 - CUT) + GAP * (as.length - 1); // as wide as a row of this height may become

/** Photos beside each other, all as high: cells { x, y, w, h }. */
function row(as, x, y, width, most) {
  const free = width - GAP * (as.length - 1), natural = free / sum(as), h = Math.min(most, natural / (1 - CUT)), k = Math.min(free / sum(as), h / (1 - CUT));
  let at = x;
  return as.map((a) => { const cell = { x: at, y, w: a * k, h }; at += cell.w + GAP; return cell; });
}

/** All layouts for photos of these shapes in a place of w by h, with `c` for the words under each. */
function layouts(as, w, h, c) {
  const n = as.length, words = c ? c + UNDER : 0, all = [row(as, 0, 0, w, h - words)];
  if (n >= 3) for (let k = 1; k < n; k++) {
    const most = (h - 2 * words - GAP) / 2, parts = [as.slice(0, k), as.slice(k)], wide = Math.min(w, ...parts.map((p) => widest(p, most)));
    const one = row(parts[0], 0, 0, wide, most);
    all.push([...one, ...row(parts[1], 0, one[0].h + words + GAP, wide, most)]);
  }
  if (n === 3) { // one large, two above each other beside it
    const small = (h - GAP) / 2 - words, right = Math.min(...as.slice(1).map((a) => (a * small) / (1 - CUT))), left = Math.min(w - GAP - right, (as[0] * (h - words)) / (1 - CUT));
    if (Math.max(...as.slice(1).map((a) => a * small)) * (1 - CUT) <= right) all.push([{ x: 0, y: 0, w: left, h: h - words }, { x: left + GAP, y: 0, w: right, h: small }, { x: left + GAP, y: small + words + GAP, w: right, h: small }]);
  }
  return all;
}

/** Where each photo stands, and how much room its words have. `texts`: the words under the photos. */
export function arrange(as, texts, w, h, font) {
  let best = null;
  for (const c of texts.some(Boolean) ? STEPS.slice(1) : STEPS.slice(0, 1)) {
    for (const cells of layouts(as, w, h, c)) {
      if (cells.some((q) => q.w < 60 || q.h < 60)) continue;
      const over = c < STEPS.at(-1) && cells.some((q, i) => texts[i] && heightOf(texts[i], q.w, font, SIZE) > c + 0.5), area = sum(cells.map((q) => q.w * q.h));
      if (!over && area > (best?.area ?? 0)) best = { cells, c, area };
    }
  }
  return best;
}

export function gallery(page, photos, x, y, w, h, words) {
  const texts = photos.map((p) => p.caption), as = photos.map((p) => (p.photo ? Math.min(2.4, Math.max(0.6, p.photo.width / p.photo.height)) : 1.4)), got = arrange(as, texts, w, h, page.look.text);
  const used = Math.max(...got.cells.map((q) => q.y + q.h)) + (got.c ? got.c + UNDER : 0), down = y + Math.max(0, h - used) * 0.35;
  got.cells.forEach((q, i) => {
    if (photos[i].photo) page.picture(photos[i].photo, x + q.x, down + q.y, q.w, q.h, { crop: CUT + 0.01, align: "l", anchor: "t" }); else page.shape("rect", x + q.x, down + q.y, q.w, q.h, { colour: page.look.block });
    words(page, texts[i], x + q.x, down + q.y + q.h + UNDER, q.w, got.c, { size: SIZE, least: 10, colour: page.look.soft });
  });
}
