// The kinds of slide, each one drawn for its own content. What they share is what makes a presentation look finished: the same margins and the same
// frame on every page, one idea per page, columns that line up, whole photos and never stretched ones, numbers on a photo that lead to the
// points beside it, and one grey box that says what it means. Points on a page of 960 by 540.
import { gallery } from "./gallery.js";
import { Page } from "./draw.js";
import { heightOf, lineHeight, sizeFor, widthOf } from "./fit.js";
import { onTop } from "./looks.js";

const L = 54, R = 906, WIDE = R - L, TOP = 92, END = 488;
export class TooLong extends Error {}
const clean = (s) => String(s ?? "").replace(/\s*—\s*/g, ", ").replace(/[ \t]+/g, " ").trim();
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const point = (p) => (typeof p === "string" ? { head: "", text: clean(p) } : { head: clean(p?.head), text: clean(p?.text), at: p?.at });

/** About how many characters fit in a box at this size, a little too few rather than too many. */
const roomFor = (w, h, font, size, bold) => Math.max(8, Math.floor((w / widthOf("e", font, size, bold)) * 0.9) * Math.max(1, Math.floor(h / lineHeight(font, size))));

/** Words in a box at the largest size that fits; what does not fit even at the smallest is sent back to be shortened. */
function words(page, text, x, y, w, h, o = {}) {
  const t = clean(text), font = o.font ?? page.look.text;
  if (!t) return 0;
  const size = sizeFor([{ text: t, w, h: h - (t.split("\n").length - 1) * (o.gap ?? 0) }], font, o.size ?? 14, o.least ?? 11, o.bold);
  if (size === null) throw new TooLong(`“${t.slice(0, 60)}…” is too long for its place: ${roomFor(w, h, font, o.least ?? 11, o.bold)} characters at most`);
  page.text(t, x, y, w, h, { ...o, font, size });
  return size;
}
const title = (page, text, x = L, w = WIDE, y = TOP, size = 30) => words(page, text, x, y, w, 50, { font: page.look.title, size, least: 20, bold: true, title: true, anchor: "ctr" });

/** A photo and a few words, nothing else: the photo as large as it goes, the words beside it, both around the same middle line. */
function alone(page, d, shape) {
  const { look } = page, at = page.picture(d.photo, L, TOP - 4, shape > 1.15 ? 590 : 400, END - TOP + 4, { align: "l" }), x = at.x + at.w + 40, w = R - x, text = clean(d.title), widest = text.split(" ").reduce((a, b) => (b.length > a.length ? b : a), "");
  let size = sizeFor([{ text, w, h: 200 }], look.title, 44, 20, true);
  while (size > 20 && heightOf(widest, w, look.title, size, true) > lineHeight(look.title, size) * 1.5) size--; // no word is cut in two
  if (size === null) throw new TooLong(`“${text}” is too long beside a photo that stands alone: about 60 characters`);
  const h = heightOf(text, w, look.title, size, true) + 4, cap = d.caption ? Math.min(96, heightOf(clean(d.caption), w, look.text, 14) + 4) : 0, y = at.y + (at.h - h - (cap && cap + 12)) / 2 + 12;
  page.shape("rect", x, y - 24, 44, 4, { colour: look.accent });
  page.text(text, x, y, w, h, { font: look.title, size, bold: true, title: true });
  if (cap) words(page, d.caption, x, y + h + 12, w, cap, { size: 14, least: 11, colour: look.soft });
}

/** The points of one page, all at the same size, each with its number, its heading and its words. Returns nothing: it fills the height it is given. */
function points(page, all, x, y, w, h, { numbers = true, most = 14, least = 11.5, on = page.look.block } = {}) {
  const ps = all.map(point), step = h / ps.length, left = numbers ? 32 : 0, headSize = ps.some((p) => p.text) ? Math.min(20, most + 2) : sizeFor(ps.map((p) => ({ text: p.head, w: w - left, h: step - 8 })), page.look.title, 26, 16, true) ?? 16, headH = (p) => (p.head ? heightOf(p.head, w - left, page.look.title, headSize, true) + 3 : 0);
  const size = sizeFor(ps.map((p) => ({ text: p.text, w: w - left, h: step - headH(p) - 8 })), page.look.text, most, least);
  if (size === null) throw new TooLong(`${ps.length} points do not fit beside each other here: shorten them to about ${Math.max(40, Math.floor((w - left) / 6) * 2)} characters each`);
  ps.forEach((p, i) => {
    const at = y + i * step, hh = headH(p);
    if (numbers) page.dot(i + 1, x, at + (p.head ? (lineHeight(page.look.title, headSize) - 20) / 2 : (lineHeight(page.look.text, size) - 20) / 2), 20, { on: onTop(page.look.accent) });
    if (p.head) page.text(p.head, x + left, at, w - left, hh, { font: page.look.title, size: headSize, bold: true });
    if (p.text) page.text(p.text, x + left, at + hh, w - left, step - hh - 6, { size });
  });
  return on;
}

/** "So what?": what the page means, in one or two lines. */
function so(page, text, x, y, w, h) {
  if (!text) return;
  page.shape("rect", x, y, w, h, { colour: page.look.block });
  page.shape("rect", x, y, 4, h, { colour: page.look.accent });
  words(page, text, x + 18, y + 6, w - 32, h - 12, { size: 20, least: 10.5, anchor: "ctr", italic: true });
}

/** One line of words, cut at a word when it is too long for its place. */
const short = (text, w, font, size) => {
  let t = text;
  while (widthOf(t, font, size, true) > w && /\s/.test(t)) t = `${t.replace(/…$/, "").replace(/[\s,.:;]+\S*$/, "")}…`;
  return widthOf(t, font, size, true) > w ? `${t.slice(0, Math.floor(w / size))}…` : t;
};

function frame(page, deck, slide, n) {
  const { look } = page, label = clean(slide.label), section = clean(slide.section ?? deck.section ?? deck.title);
  if (look.frame === "lines") { page.rule(0, 21.6, 960, look.ink); page.rule(0, 70.6, 960, look.ink); page.rule(0, 503, 960, look.ink); page.rule(0, 526, 960, look.ink); }
  if (look.frame === "side") page.shape("rect", 0, 0, 14, 540, { colour: look.accent });
  if (look.frame === "rule") page.shape("rect", L, 72, 40, 3, { colour: look.accent });
  const y = 36, head = { font: look.title, size: 12, colour: look.soft };
  page.text(short(section, label ? 270 : 640, look.title, 12), L, y, label ? 276 : 660, 20, { ...head, bold: true, name: "Section" });
  if (label) page.text(short(label, 280, look.title, 12), 480 - 144, y, 288, 20, { ...head, align: "ctr", name: "Label" });
  page.text(String(n), R - 100, y, 100, 20, { ...head, align: "r", name: "Page number" });
  const credits = page.pictures.map((p) => p.credit).filter(Boolean);
  const line = `Photo: ${credits.join("; ")}`;
  page.crowded = credits.length > 0 && widthOf(line, look.text, 8.5) > WIDE; // then they are named on the last slide (talk.js)
  if (credits.length) page.text(page.crowded ? "Photos: see the last slide" : line, L, 507, WIDE, 14, { size: 8.5, colour: look.soft, name: "Credit" });
}

const KINDS = {
  cover(page, d) {
    const { look } = page, photo = d.photo, wide = photo && photo.width / photo.height >= 1.45, w = photo && !wide ? 420 : WIDE, y = wide ? 326 : 158, room = wide ? 96 : 176;
    if (wide) page.picture(photo, 0, 0, 960, 296, { crop: true }); else if (photo) page.picture(photo, 516, 0, 444, 540, { crop: true });
    page.shape("rect", L, y, 56, 5, { colour: look.accent });
    const size = sizeFor([{ text: clean(d.title), w, h: room }], look.title, 56, 26, true);
    if (size === null) throw new TooLong("the title of the talk is too long: eight words at most");
    const h = heightOf(clean(d.title), w, look.title, size, true) + 4, below = y + 18 + h;
    page.text(clean(d.title), L, y + 18, w, h, { font: look.title, size, bold: true, title: true });
    words(page, d.subtitle, L, below + 6, w, wide ? 40 : 64, { font: look.title, size: 22, least: 13, italic: true, colour: look.soft });
    words(page, d.by, L, 480, photo && !wide ? w : 480, 24, { size: 13, colour: look.soft });
    if (photo) words(page, `Photo: ${photo.credit}`, wide ? 546 : L, wide ? 488 : 508, wide ? 360 : w, 24, { size: 8.5, least: 6, colour: look.soft, align: wide ? "r" : "l", name: "Credit" });
  },
  /** Two to six things in a grid: what the talk is about, or what belongs together. */
  grid(page, d) {
    const ps = list(d.points).map(point), n = ps.length, columns = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : 4, rows = Math.ceil(n / columns), gap = 32, w = (WIDE - gap * (columns - 1)) / columns;
    title(page, d.title);
    let y = TOP + 62;
    if (d.intro) { words(page, d.intro, L, y, WIDE, 44, { size: 14, colour: page.look.soft }); y += 54; }
    const end = d.so ? 424 : END, h = (end - y - 24 * (rows - 1)) / rows, photos = list(d.points).map((p) => p?.photo), pictured = photos.some(Boolean), bare = ps.every((p) => !p.text), airy = !pictured && rows === 1, headSize = airy ? sizeFor(ps.map((p) => ({ text: p.head, w, h: 72 })), page.look.title, 28, 16, true) ?? 16 : bare ? sizeFor(ps.map((p) => ({ text: p.head, w, h: 64 })), page.look.title, 28, 16, true) ?? 16 : columns > 3 ? 16 : 20, headH = Math.max(...ps.map((p) => heightOf(p.head, w, page.look.title, headSize, true)));
    const ph = pictured ? Math.min(rows > 1 ? h * 0.52 : h * 0.62, w / 1.4) : 0, top = (pictured ? ph + 12 : n <= 3 ? 46 : 12);
    const size = sizeFor(ps.map((p) => ({ text: p.text, w, h: h - top - headH - 8 })), page.look.text, airy ? 24 : columns > 3 ? 15 : 18, 11);
    if (size === null) throw new TooLong(`the ${n} points are too long: about ${Math.floor(w / 6.2) * Math.max(1, Math.floor((h - top - headH - 8) / 17))} characters each at most`);
    const low = airy ? Math.max(0, h - top - headH - 6 - Math.max(...ps.map((p) => heightOf(p.text, w, page.look.text, size)))) * 0.3 : 0; // few words stand a little lower, not stuck to the top
    ps.forEach((p, i) => {
      const x = L + (i % columns) * (w + gap), at = y + Math.floor(i / columns) * (h + 24) + low;
      if (pictured) { if (photos[i]) page.picture(photos[i], x, at, w, ph, { crop: true }); else page.shape("rect", x, at, w, ph, { colour: page.look.block }); }
      else { page.rule(x, at, w, page.look.accent, 1.5); if (n <= 3) page.dot(i + 1, x, at + 14, 24, { on: onTop(page.look.accent) }); }
      if (p.head) page.text(p.head, x, at + top, w, headH, { font: page.look.title, size: headSize, bold: true });
      if (p.text) page.text(p.text, x, at + top + (headH ? headH + 6 : 0), w, h - top - headH - 6 - low, { size });
    });
    so(page, d.so, L, 436, WIDE, 52);
  },
  /** Facts in rows, a name on the left and what is known on the right, with a photo when there is one. */
  facts(page, d) {
    const rows = list(d.rows).map((r) => (Array.isArray(r) ? r : [r?.name ?? r?.head, r?.value ?? r?.text]).map(clean)), w = d.photo ? 540 : WIDE, y = TOP + 62, h = (END - y) / rows.length, first = Math.min(220, w * 0.3);
    title(page, d.title, L, w);
    if (d.photo) page.picture(d.photo, 630, TOP + 4, 276, END - TOP - 4, { align: "r", crop: 0.45 });
    const size = sizeFor(rows.map(([, v]) => ({ text: v, w: w - first - 16, h: h - 10 })), page.look.text, 19, 11), head = sizeFor(rows.map(([k]) => ({ text: k, w: first, h: h - 10 })), page.look.title, 18, 11, true);
    if (size === null || head === null) throw new TooLong(`the ${rows.length} rows are too long: shorten them or leave some out`);
    rows.forEach(([k, v], i) => { const at = y + i * h; page.rule(L, at, w, i ? page.look.soft : page.look.accent, i ? 0.75 : 1.5); page.text(k, L, at + 1, first, h - 2, { font: page.look.title, size: head, bold: true, anchor: "ctr" }); page.text(v, L + first + 16, at + 1, w - first - 16, h - 2, { size, anchor: "ctr" }); });
  },
  /** One photo and what to see in it. A tall or square photo stands on the left, a very wide one lies on top. `at` of a point: where it is on the photo, [across, down] from 0 to 1. */
  photo(page, d) {
    const p = d.photo, ps = list(d.points), shape = p.width / p.height, marks = (at) => ps.forEach((q, i) => { if (Array.isArray(q?.at)) page.dot(i + 1, at.x + q.at[0] * at.w - 11.5, at.y + q.at[1] * at.h - 11.5, 23, { colour: "FFFFFF", on: "111111", line: "111111" }); });
    if (!ps.length && !d.so && shape <= 2.1) return alone(page, d, shape);
    if (shape > 2.1) {
      title(page, d.title, L, d.caption ? 480 : WIDE, 84, 26);
      words(page, d.caption, 546, 96, 360, 36, { size: 12, colour: page.look.soft, italic: true, align: "r", anchor: "ctr" });
      const at = page.picture(p, L, 142, WIDE, d.so ? 190 : ps.length ? 214 : END - 142), y = at.y + at.h + 16, end = d.so ? 432 : END, w = (WIDE - 32 * (ps.length - 1)) / Math.max(1, ps.length);
      marks(at);
      const all = ps.map(point), headH = Math.max(0, ...all.map((q) => (q.head ? heightOf(q.head, w - 30, page.look.title, 14, true) + 3 : 0))), size = sizeFor(all.map((q) => ({ text: q.text, w: w - 30, h: end - y - headH })), page.look.text, 13, 10.5);
      if (size === null) throw new TooLong(`the points under “${clean(d.title)}” are too long: about ${Math.floor((w - 30) / 5.6) * Math.floor((end - y - headH) / 16)} characters each at most`);
      all.forEach((q, i) => { const x = L + i * (w + 32); page.dot(i + 1, x, y, 20, { on: onTop(page.look.accent) }); if (q.head) page.text(q.head, x + 30, y, w - 30, headH, { font: page.look.title, size: 14, bold: true }); if (q.text) page.text(q.text, x + 30, y + headH, w - 30, end - y - headH, { size }); });
      so(page, d.so, L, 442, WIDE, 46);
      return;
    }
    const at = page.picture(p, L, TOP - 4, shape > 1.15 ? 460 : 390, END - TOP + 4, { align: "l" }), x = at.x + at.w + 36, w = R - x;
    marks(at);
    const two = heightOf(clean(d.title), w, page.look.title, 22, true) > lineHeight(page.look.title, 22) * 1.2 ? 14 : 0; // a longer title beside the photo gets a second line
    words(page, d.title, x, TOP - 6, w, 50 + two, { font: page.look.title, size: 26, least: 18, bold: true, title: true, anchor: "ctr" });
    const cap = d.caption ? Math.min(40, heightOf(clean(d.caption), w, page.look.text, 12)) : 0;
    if (cap) words(page, d.caption, x, TOP + 46 + two, w, cap + 2, { size: 12, least: 10.5, italic: true, colour: page.look.soft });
    const y = TOP + 58 + cap + two, end = d.so ? 402 : END;
    if (ps.length) points(page, ps, x, y, w, end - y, { most: 17 });
    so(page, d.so, x, 412, w, 76);
  },
  /** Several photos, each with a line under it. */
  photos(page, d) {
    title(page, d.title);
    gallery(page, list(d.photos).map((p) => ({ photo: p.photo, caption: clean(p.caption) })), L, TOP + 62, WIDE, END - TOP - 62, words);
  },
  /** One to four big numbers. */
  numbers(page, d) {
    const ns = list(d.numbers).map((q) => ({ n: clean(q.n), text: clean(q.text) })), w = (WIDE - 36 * (ns.length - 1)) / ns.length, one = ns.length === 1, high = one ? 132 : 100, size = sizeFor(ns.map((q) => ({ text: q.n, w, h: high })), page.look.title, one ? 104 : 66, 24, true);
    title(page, d.title);
    if (size === null) throw new TooLong("a big number is too long: write 2,000 or 5 km");
    ns.forEach((q, i) => { const x = L + i * (w + 36); page.rule(x, 190, w, page.look.accent, 1.5); page.text(q.n, x, 204, w, high, { font: page.look.title, size, bold: true, colour: page.look.accent, anchor: "ctr" }); words(page, q.text, x, 212 + high, w, one ? 64 : 96, { size: one ? 24 : 19 }); });
    so(page, d.so, L, 424, WIDE, 60);
  },
  /** A sentence that stands alone. */
  quote(page, d) {
    page.shape("rect", L, 170, 4, 170, { colour: page.look.accent });
    if (d.title ?? d.label) title(page, d.title ?? d.label, L, WIDE, TOP, 20);
    words(page, d.text, L + 28, 166, WIDE - 60, 178, { font: page.look.title, size: 40, least: 20, italic: true, anchor: "ctr", title: !(d.title ?? d.label) });
    words(page, d.by, L + 28, 360, WIDE - 60, 30, { size: 14, colour: page.look.soft });
  },
  /** Points without a photo. */
  points(page, d) {
    title(page, d.title);
    const end = d.so ? 418 : END, y = TOP + (d.caption ? 96 : 72);
    words(page, d.caption, L, TOP + 54, WIDE, 34, { size: 14, italic: true, colour: page.look.soft });
    if (d.points?.length) points(page, d.points, L, y, WIDE, end - y, { most: 24, least: 15 });
    so(page, d.so, L, 430, WIDE, 58);
  },
  sources(page, d) { title(page, d.title ?? "Sources"); words(page, list(d.lines).map(clean).join("\n"), L, TOP + 66, WIDE, END - TOP - 66, { size: 17, least: 9, gap: 6 }); },
};
export const KIND_NAMES = Object.keys(KINDS);

/** Draws one slide; `n` its number. The cover has no frame. */
export function drawSlide(look, deck, slide, n) {
  const page = new Page(look), kind = Object.hasOwn(KINDS, slide.kind) ? slide.kind : slide.photo ? "photo" : slide.rows ? "facts" : "points";
  KINDS[kind](page, kind === "cover" ? { ...deck, ...slide } : slide);
  if (kind !== "cover") frame(page, deck, slide, n); else if (look.frame === "side") page.shape("rect", 0, 0, 14, 540, { colour: look.accent });
  return page;
}
