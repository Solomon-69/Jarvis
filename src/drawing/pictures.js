// A free, large, clear photo of the thing to draw, from which Jarvis draws (never shown). Several free sources are asked at once, because the first is
// often too busy: Wikimedia Commons (its featured and its quality pictures), the picture of the Wikipedia article, and Openverse.
import { searchWords, UNFIT } from "./words.js";

const AGENT = "picture-finder/1.0", WIDE = 1920, SMALL = 500, LEAST = 1000, ENOUGH_MS = 1800, RIGHT_MS = 4000, LAST_MS = 9000, BIGGEST = 25e6;
const COMMONS = "https://commons.wikimedia.org/w/api.php", WIKIPEDIA = "https://en.wikipedia.org/w/api.php", OPENVERSE = "https://api.openverse.org/v1/images/";
/** No photo of the thing itself. */
const POOR = /\b(?:maps?|logo|flag|coat of arms|diagram|chart|stamp|coin|banknote|poster|sign|skeleton|skull|anatomy|distribution|range|icon|svg|screenshot|book|page|manuscript|newspaper|collage|montage|comparison|grave|plaque|statue|sculpture|drawing|painting|engraving|lithograph|illustration|print|x-?ray|microscop\w*|radiograph|panorama)\b/i;
const plain = (s) => String(s ?? "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const name = (title) => plain(title).replace(/^File:/, "").replace(/\.\w{3,4}$/, "").replace(/_/g, " ");
const stem = (w) => w.replace(/(?:ies|y)$/, "i").replace(/(?:es|s)$/, "");

/** How many of the wanted words the title has, 0 to 1. */
export function fits(title, wanted) {
  const has = new Set(name(title).toLowerCase().split(/[^\p{L}\p{N}]+/u).map(stem)), words = wanted.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);
  return words.length ? words.filter((w) => has.has(w)).length / words.length : 0;
}
/** How much of the title is about the wanted thing, 0 to 1, and less than nothing for a title that lists several things ("Ferris wheel, bouncing castle and carousel at night in …", 30 Dec 2026, for a castle at night). */
export function about(title, wanted) {
  const words = name(title).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^\d+$/.test(w)), want = new Set(searchWords(wanted).split(" ").map(stem));
  const share = words.length ? words.filter((w) => want.has(stem(w))).length / words.length : 0;
  return share - (/,[^,]+\b(?:and|&)\b/i.test(name(title)) && !/,|\band\b/i.test(wanted) ? 1 : 0);
}
/** Large, of a usual shape, and a photo. */
export const usable = (p) => !!p?.url && p.width >= LEAST && p.height >= 600 && p.width / p.height >= 0.5 && p.width / p.height <= 2.4 && !UNFIT.test(`${p.title} ${p.about ?? ""}`);
const score = (p, wanted) => p.worth + 2 * fits(p.title, wanted) + about(p.title, wanted) - (POOR.test(name(p.title)) && !POOR.test(wanted) ? 1.5 : 0) + (p.width / p.height >= 0.7 && p.width / p.height <= 1.9 ? 0.3 : 0) - p.at * 0.08;

const BUSY = /busy|ratelimited|maxlag|answer 5\d\d/, AGAIN_MS = [300, 900];
/** A busy source is asked again a moment later; one that says "too often" (429) is left alone. */
async function ask(url, params, o) {
  for (let n = 0; ; n++) {
    try { return await once(url, params, o); } catch (e) {
      if (n >= AGAIN_MS.length || !BUSY.test(e.message) || o.signal?.aborted) throw e;
      await new Promise((ok) => setTimeout(ok, AGAIN_MS[n]));
    }
  }
}
async function once(url, params, { fetch, signal }) {
  const r = await fetch(`${url}?${new URLSearchParams(params)}`, { headers: { "user-agent": AGENT, accept: "application/json" }, signal });
  if (!r.ok) throw new Error(`answer ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error.code ?? "error");
  return j;
}
const wiki = { action: "query", format: "json", formatversion: "2", generator: "search" };
const commons = (kind, worth) => async (wanted, o) => {
  const j = await ask(COMMONS, { ...wiki, gsrsearch: `filetype:bitmap ${wanted} incategory:"${kind}"`, gsrnamespace: "6", gsrlimit: "12", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(WIDE), iiextmetadatafilter: "Artist|LicenseShortName|Categories" }, o);
  return (j.query?.pages ?? []).map((p) => ({ i: p.imageinfo?.[0], p })).filter(({ i }) => /jpeg|png/.test(i?.mime ?? "")).map(({ i, p }) => ({ title: p.title, at: p.index - 1, worth, url: i.width > WIDE ? i.thumburl : i.url, small: copyOf(i.thumburl, SMALL), width: i.width, height: i.height, by: plain(i.extmetadata?.Artist?.value).slice(0, 60), licence: plain(i.extmetadata?.LicenseShortName?.value), about: i.extmetadata?.Categories?.value, from: "Wikimedia Commons" }));
};
/** The picture on top of the article: always of the thing itself, so it counts when the article is named like it. */
async function article(wanted, o, subject) {
  const scene = /\b(?:on|in|at|with|under|over|near|by|and)\b/i.test(subject); // "a dog on a beach" is no article
  const j = await ask(WIKIPEDIA, { ...wiki, gsrsearch: wanted, gsrlimit: "3", prop: "pageimages", piprop: "thumbnail|original|name", pithumbsize: String(WIDE), pilicense: "free" }, o);
  return (j.query?.pages ?? []).filter((p) => p.original && /\.(?:jpe?g|png)(?:\?|$)/i.test(p.original.source)).map((p) => ({ title: p.title, at: p.index - 1, worth: fits(p.title, wanted) === 1 && !scene ? 1 : -1, url: p.original.width > WIDE ? p.thumbnail?.source ?? p.original.source : p.original.source, small: copyOf(p.thumbnail?.source, SMALL), width: p.original.width, height: p.original.height, about: p.pageimage, from: "Wikipedia" }));
}
/** The pictures inside the article of that name: found by its title, so it answers also while the search is busy. */
async function inside(wanted, o) {
  const j = await ask(WIKIPEDIA, { action: "query", format: "json", formatversion: "2", redirects: "1", titles: wanted.replace(/^./, (c) => c.toUpperCase()), generator: "images", gimlimit: "40", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(WIDE), iiextmetadatafilter: "Artist|LicenseShortName|Categories" }, o);
  return (j.query?.pages ?? []).map((p) => ({ i: p.imageinfo?.[0], p })).filter(({ i, p }) => /jpeg/.test(i?.mime ?? "") && fits(p.title, wanted) > 0).map(({ i, p }, at) => ({ title: p.title, at, worth: 0.2, url: i.width > WIDE ? i.thumburl : i.url, small: copyOf(i.thumburl, SMALL), width: i.width, height: i.height, by: plain(i.extmetadata?.Artist?.value).slice(0, 60), licence: plain(i.extmetadata?.LicenseShortName?.value), about: plain(i.extmetadata?.Categories?.value).replace(/\|/g, " "), from: "Wikimedia Commons" }));
}
async function openverse(wanted, o) {
  const j = await ask(OPENVERSE, { q: wanted, page_size: "12", size: "large", category: "photograph", license: "by,by-sa,cc0,pdm", mature: "false" }, o);
  return (j.results ?? []).filter((p) => !p.mature && /^(?:jpe?g|png)$/i.test(p.filetype ?? "jpg")).map((p, at) => ({ title: p.title ?? "", at, worth: 0, url: smaller(p.url), small: p.thumbnail, width: p.width, height: p.height, by: p.creator, licence: `CC ${String(p.license).toUpperCase()}`, about: (p.tags ?? []).map((t) => t.name).join(" "), from: p.source === "flickr" ? "Flickr" : "Openverse" }));
}
/** The same Wikimedia copy in another width; the sizes are fixed ones. */
const copyOf = (thumb, width) => (thumb ? String(thumb).replace(/\/\d+px-/, `/${width}px-`) : undefined);
/** Wikimedia keeps smaller copies of its pictures. */
export const smaller = (url) => String(url).replace(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/(\w)\/(\w\w)\/([^/?]+\.(?:jpe?g|png))$/i, (_, a, b, c, d) => `${a}/thumb/${b}/${c}/${d}/${WIDE}px-${d}`);

export const SOURCES = { commons: commons("Featured pictures on Wikimedia Commons|Quality images", 1.2), article, inside, openverse };

/** The best pictures for the subject, best first. Waits for all sources a short time, longer while nothing fits well, and longest while none has anything. */
export async function findPictures(subject, { fetch = globalThis.fetch, signal, sources = SOURCES, enough = ENOUGH_MS, patient = RIGHT_MS, last = LAST_MS, log } = {}) {
  const wanted = searchWords(subject), found = [], timeout = AbortSignal.any([AbortSignal.timeout(last), ...(signal ? [signal] : [])]);
  if (UNFIT.test(subject)) return [];
  const best = () => found.map((p) => ({ ...p, score: score(p, wanted) })).filter((p) => fits(p.title, wanted) > 0 || p.from !== "Wikipedia").sort((a, b) => b.score - a.score);
  let some, right; const first = new Promise((ok) => { some = ok; }), good = new Promise((ok) => { right = ok; });
  const all = Promise.all(Object.entries(sources).map(async ([key, look]) => {
    try {
      const here = (await look(wanted, { fetch, signal: timeout }, subject)).filter(usable);
      found.push(...here);
      if (here.length) some();
      if (here.some((p) => fits(p.title, wanted) > 0.6)) right();
      log?.(`drawing: ${here.length} pictures from ${key}`);
    } catch (e) { log?.(`drawing: ${key} gave nothing: ${e.message}`); }
  }));
  const timers = [], after = (ms) => new Promise((ok) => { timers.push(setTimeout(ok, ms)); });
  const short = after(enough), patience = after(Math.max(enough, patient));
  await Promise.race([all, short]);
  await Promise.race([all, good, patience]); // only an arctic fox so far, for a red one: the others may have better (30 Dec 2026)
  await Promise.race([all, first]);
  timers.forEach(clearTimeout);
  return best();
}

/** Its bytes, or null. `small`: the little copy it is judged by. */
export async function fetchPicture(picture, { fetch = globalThis.fetch, signal, small = false, wait = LAST_MS } = {}) {
  const r = await fetch(small ? picture.small ?? picture.url : picture.url, { headers: { "user-agent": AGENT }, signal: AbortSignal.any([AbortSignal.timeout(wait), ...(signal ? [signal] : [])]) });
  if (!r.ok || !/^image\/(?:jpeg|png)/.test(r.headers.get("content-type") ?? "")) return null;
  const b = Buffer.from(await r.arrayBuffer());
  return b.length > 3000 && b.length < BIGGEST ? b : null;
}
