// A whole presentation: from the words of each slide to a file, with photos found on the way, and one picture of all slides to look at.
import { tidy, turned } from "./check.js";
import { drawSlide, TooLong } from "./kinds.js";
import { Page, pptx } from "./draw.js";
import { lookFor } from "./looks.js";
import { photosFor } from "./photos.js";
import { zip } from "./zip.js";

const MOST = 40, GAP = 24, ACROSS = 3;
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);

/** Every photo a slide asks for in words. */
function places(slide) {
  return [slide.photo, ...["photos", "points"].flatMap((key) => list(slide[key]).map((p) => p?.photo))].filter((w) => typeof w === "string");
}

/** The slides with their photos in place; what was not found is left out and said. `album`: photos found before, words -> photo. */
export async function withPhotos(slides, album = new Map(), deps = {}) {
  const wanted = [...new Set(slides.flatMap(places))].filter((w) => !album.has(w)), missing = [];
  const used = new Set([...album.values()].map((p) => p.name));
  for (const [w, p] of await photosFor(wanted, { ...deps, used })) if (p instanceof Error) missing.push(p.message); else album.set(w, p);
  deps.signal?.throwIfAborted();
  const get = (w) => (typeof w === "string" ? album.get(w) : w);
  const filled = slides.map((s) => ({
    ...s, photo: get(s.photo),
    ...(s.photos && { photos: s.photos.map((p) => ({ ...p, photo: get(p.photo) })) }),
    ...(s.points && { points: s.points.map((p) => ({ ...p, photo: get(p.photo) })) }),
  }));
  return { slides: filled.map((s) => (s.kind === "photo" && !s.photo ? { ...s, kind: "points", points: s.points ?? [] } : s)), missing: [...new Set(missing)] };
}

/** Changes asked for later: { slide: 3, set: {…} }, { slide: 4, remove: true }, { after: 2, add: {…} }, { slide: 5, to: 2 }. Numbers are those before the changes. */
export function changed(slides, changes) {
  const row = slides.map((s, i) => ({ n: i + 1, s })); // a slide that is taken away keeps its number to the end: "after 3" still means that place
  for (const c of list(changes)) {
    const at = row.findIndex((r) => r.n === Number(c.slide));
    if (!c || !(c.add || c.set || c.remove || c.to)) throw new Error(`a change needs set, add, remove or to: ${JSON.stringify(c).slice(0, 80)}`);
    if (c.add) { const after = Number(c.after ?? slides.length), i = after === 0 ? 0 : row.findIndex((r) => r.n === after) + 1; if (after && !i) throw new Error(`there is no slide ${c.after}`); row.splice(i, 0, { n: null, s: c.add }); continue; }
    if (at < 0 || (row[at].gone && !c.set)) throw new Error(`there is no slide ${c.slide}: the talk has ${slides.length}`);
    if (c.remove) row[at] = { ...row[at], gone: true };
    else if (c.to) { const [r] = row.splice(at, 1), i = row.findIndex((x) => x.n === Number(c.to)); row.splice(i < 0 ? row.length : Number(c.to) > Number(c.slide) ? i + 1 : i, 0, r); }
    else row[at] = { ...row[at], gone: false, s: turned(row[at].s, c.set) };
  }
  return row.filter((r) => !r.gone).map((r) => r.s);
}

/** The slides in the form the drawing knows; what is wrong is said for all of them at once. */
export function ready(slides) {
  if (!slides.length || slides.length > MOST) throw new Error(`a talk has 1 to ${MOST} slides`);
  const all = slides.map(tidy), wrong = all.flatMap((t, i) => t.wrong.map((w) => `slide ${i + 1}: ${w}`));
  if (wrong.length) throw new TooLong(wrong.join("\n"));
  return all.map((t) => t.slide);
}

/** Photos whose names had no room on their own slide are listed on the last one: whoever took them has to be named. */
function named(look, deck, slides, pages) {
  const lines = pages.flatMap((p, i) => (p.crowded ? [`Photos on slide ${i + 1}: ${p.pictures.map((x) => x.credit).join("; ")}`] : []));
  if (!lines.length) return pages;
  const at = slides.findLastIndex((s) => s.kind === "sources"), n = at < 0 ? pages.length : at, own = at < 0 ? { kind: "sources", title: "Photos" } : slides[at];
  return pages.toSpliced(n, at < 0 ? 0 : 1, drawSlide(look, deck, { ...own, lines: [...list(own.lines), ...lines] }, n + 1));
}

/** Draws every slide. Whatever does not fit is said for all slides at once, so that it is put right in one go. */
export function drawAll(look, deck, slides) {
  const wrong = [], pages = slides.map((s, i) => {
    try { return drawSlide(look, deck, s, i + 1); } catch (e) { if (!(e instanceof TooLong)) throw e; wrong.push(`slide ${i + 1}: ${e.message}`); return null; }
  });
  if (wrong.length) throw new TooLong(wrong.join("\n"));
  return named(look, deck, slides, pages);
}

export const toFile = (deck, pages, look) => zip(pptx(pages, { title: deck.title, look }));

/** One large page with all slides beside each other, for a look at the whole: the Mac makes a picture of the first page of a file without opening it. */
export function sheet(pages, look) {
  const across = Math.min(ACROSS, pages.length), rows = Math.ceil(pages.length / across), size = { w: across * (960 + GAP) + GAP, h: rows * (540 + GAP) + GAP }, page = new Page({ ...look, paper: "8A8A8A" });
  pages.forEach((p, i) => {
    const x = GAP + (i % across) * (960 + GAP), y = GAP + Math.floor(i / across) * (540 + GAP), first = page.pictures.length;
    page.shape("rect", x, y, 960, 540, { colour: p.look.paper });
    page.pictures.push(...p.pictures);
    page.group(x, y, p.xml.map((one) => one.replace(/rIdP(\d+)/g, (_, n) => `rIdP${first + Number(n)}`).replace(/<a:fld [^>]*>/g, "<a:r>").replaceAll("</a:fld>", "</a:r>")));
  });
  return zip(pptx([page], { title: "All slides", look: page.look, size }));
}
export { lookFor };
