// A free, large, clear photo of the thing to draw, from which Jarvis draws (never shown). Several free sources are asked at once, because the first is
// often too busy: Wikimedia Commons (its featured and its quality pictures), the picture of the Wikipedia article, iNaturalist (animals and plants) and,
// only when those have nothing that fits, Openverse: without a key it answers ten searches a day.
import { fromAgency } from "./marks.js";
import { IMAGINED, mainThing, nameIn, searchWords, UNFIT } from "./words.js";

const AGENT = "picture-finder/1.0", WIDE = 1920, SMALL = 500, LEAST = 1000, ENOUGH_MS = 1800, RIGHT_MS = 2500, LAST_MS = 9000, SEARCH_MS = 9000, SPARE_MS = 2500, BIGGEST = 25e6;
const WIKIDATA = "https://www.wikidata.org/w/api.php", COMMONS = "https://commons.wikimedia.org/w/api.php", WIKIPEDIA = "https://en.wikipedia.org/w/api.php", OPENVERSE = "https://api.openverse.org/v1/images/", NATURE = "https://api.inaturalist.org/v1/";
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
/** An article is about the last word of its name: "Bengal tiger" is a tiger, "Clouded tiger cat" and "Tiger Woods" are none (31 Dec 2026). */
export function isOf(title, subject) {
  const last = (s) => stem(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).at(-1) ?? "");
  return last(name(title).replace(/\s*[(,].*$/, "")) === last(mainThing(subject));
}
/** The whole name stands in the title: "TigerWoodsOct2011.jpg" for "Tiger Woods golfing", not "Ben&Ben" for "Big Ben" (31 Dec 2026). */
export function named(title, subject) {
  const flat = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""), t = flat(name(title));
  const words = nameIn(subject)?.split(/\s+/) ?? [];
  return words.every((w) => t.includes(flat(w.replace(/['’]s$/i, "")))); // "Iron Man's helmet": the title says "Iron Man Helmet"
}
/** How Wikipedia describes a person in one line: "American professional golfer (born 1975)". */
const LIVED = /\(born\b|\(c?\.? ?\d{3,4} ?[–-] ?\d{3,4}\)/i;
/** Large, of a usual shape, and a photo. */
export const usable = (p) => !!p?.url && p.width >= LEAST && p.height >= 600 && p.width / p.height >= 0.5 && p.width / p.height <= 2.4 && !UNFIT.test(`${p.title} ${p.about ?? ""}`) && !fromAgency(p);
const score = (p, wanted, made = false) => p.worth + 2 * fits(p.title, wanted) + about(p.title, wanted) - (POOR.test(name(p.title)) && !POOR.test(wanted) && !made && !p.web ? 1.5 : 0) + (p.width / p.height >= 0.7 && p.width / p.height <= 1.9 ? 0.3 : 0) - p.at * 0.08;

const BUSY = /busy|ratelimited|maxlag|answer 5\d\d/, AGAIN_MS = [300, 900];
const PATIENT_S = 3; // the first stroke is due after 20 s
/** A busy source is asked again a moment later; one that says "too often" (429) once more after the time it names, if that is short. */
async function ask(url, params, o) {
  for (let n = 0; ; n++) {
    try { return await once(url, params, o); } catch (e) {
      if (e.wait <= PATIENT_S && n === 0 && !o.signal?.aborted) { await new Promise((ok) => { const t = setTimeout(ok, e.wait * 1000 + 200); o.signal?.addEventListener("abort", () => { clearTimeout(t); ok(); }, { once: true }); }); if (!o.signal?.aborted) continue; }
      if (n >= AGAIN_MS.length || !BUSY.test(e.message) || o.signal?.aborted) throw e;
      await new Promise((ok) => setTimeout(ok, AGAIN_MS[n]));
    }
  }
}
/** Until when a site that said "too often" is left alone: asking it again only makes the wait longer (31 Dec 2026). */
const resting = new Map(), REST_S = 60, REST_MOST_S = 600;
export const rested = () => resting.clear();
async function once(url, params, { fetch, signal }) {
  const host = new URL(url).host, left = (resting.get(host) ?? 0) - Date.now();
  if (left > 0) throw Object.assign(new Error("answer 429"), { wait: left / 1000 });
  const r = await fetch(`${url}?${new URLSearchParams(params)}`, { headers: { "user-agent": AGENT, accept: "application/json" }, signal });
  if (r.status === 429) {
    const named = Number(r.headers?.get?.("retry-after") ?? NaN), wait = Number.isFinite(named) ? named : Infinity;
    resting.set(host, Date.now() + Math.min(Number.isFinite(wait) ? wait : REST_S, REST_MOST_S) * 1000);
    throw Object.assign(new Error("answer 429"), { wait });
  }
  if (!r.ok) throw new Error(`answer ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error.code ?? "error");
  return j;
}
const wiki = { action: "query", format: "json", formatversion: "2", generator: "search" };
const commons = (kind, worth) => async (wanted, o, subject = wanted) => {
  if (IMAGINED.test(subject)) return []; // `anywhere` asks the same site with better words
  const j = await ask(COMMONS, { ...wiki, gsrsearch: `filetype:bitmap ${wanted} incategory:"${kind}"`, gsrnamespace: "6", gsrlimit: "12", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(WIDE), iiextmetadatafilter: "Artist|LicenseShortName|Categories" }, o);
  return (j.query?.pages ?? []).map((p) => ({ i: p.imageinfo?.[0], p })).filter(({ i }) => /jpeg|png/.test(i?.mime ?? "")).map(({ i, p }) => ({ title: p.title, at: p.index - 1, worth, url: i.width > WIDE ? i.thumburl : i.url, small: copyOf(i.thumburl, SMALL), width: i.width, height: i.height, by: plain(i.extmetadata?.Artist?.value).slice(0, 60), licence: plain(i.extmetadata?.LicenseShortName?.value), about: i.extmetadata?.Categories?.value, from: "Wikimedia Commons" }));
};
/** The picture on top of the article: always of the thing itself, so it counts when the article is named like it. */
async function article(wanted, o, subject) {
  const scene = /\b(?:on|in|at|with|under|over|near|by|and)\b/i.test(subject); // "a dog on a beach" is no article
  const j = await ask(WIKIPEDIA, { ...wiki, gsrsearch: wanted, gsrlimit: "3", prop: "pageimages|description", piprop: "thumbnail|original|name", pithumbsize: String(WIDE), pilicense: "free" }, o);
  return (j.query?.pages ?? []).filter((p) => p.original && isOf(p.title, subject) && /\.(?:jpe?g|png)(?:\?|$)/i.test(p.original.source)).map((p) => ({ title: p.title, person: LIVED.test(p.description ?? ""), at: p.index - 1, worth: fits(p.title, wanted) === 1 && !scene ? 1 : -1, url: p.original.width > WIDE ? p.thumbnail?.source ?? p.original.source : p.original.source, small: copyOf(p.thumbnail?.source, SMALL), width: p.original.width, height: p.original.height, about: p.pageimage, from: "Wikipedia" }));
}
/** The pictures inside the article of that name: found by its title, so it answers also while the search is busy. */
async function inside(wanted, o, subject = wanted) {
  const j = await ask(WIKIPEDIA, { action: "query", format: "json", formatversion: "2", redirects: "1", titles: (nameIn(subject) ?? mainThing(subject).replace(/^./, (c) => c.toUpperCase())), generator: "images", gimlimit: "40", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(WIDE), iiextmetadatafilter: "Artist|LicenseShortName|Categories" }, o);
  return (j.query?.pages ?? []).map((p) => ({ i: p.imageinfo?.[0], p })).filter(({ i, p }) => /jpeg/.test(i?.mime ?? "") && fits(p.title, mainThing(subject)) > 0).map(({ i, p }, at) => ({ title: p.title, at, worth: 0.2, url: i.width > WIDE ? i.thumburl : i.url, small: copyOf(i.thumburl, SMALL), width: i.width, height: i.height, by: plain(i.extmetadata?.Artist?.value).slice(0, 60), licence: plain(i.extmetadata?.LicenseShortName?.value), about: plain(i.extmetadata?.Categories?.value).replace(/\|/g, " "), from: "Wikimedia Commons" }));
}
const imageinfo = { prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(WIDE), iiextmetadatafilter: "Artist|LicenseShortName" };
const files = (j, more) => (j.query?.pages ?? []).map((p) => ({ i: p.imageinfo?.[0], p })).filter(({ i }) => /jpeg|png/.test(i?.mime ?? "")).map(({ i, p }, at) => ({ title: p.title, at, url: i.width > WIDE ? i.thumburl : i.url, small: copyOf(i.thumburl, SMALL), width: i.width, height: i.height, by: plain(i.extmetadata?.Artist?.value).slice(0, 60), licence: plain(i.extmetadata?.LicenseShortName?.value), about: i.descriptionurl, from: "Wikimedia Commons", ...more }));
/** The photo store's own drawer of a name ("Category:Tiger Woods"): no search, so it answers when that is too busy. */
async function drawer(wanted, o, subject = wanted) {
  const who = nameIn(subject);
  if (!who) return [];
  const j = await ask(COMMONS, { action: "query", format: "json", formatversion: "2", generator: "categorymembers", gcmtitle: `Category:${who}`, gcmtype: "file", gcmlimit: "50", ...imageinfo }, o);
  return files(j, { worth: 0.3 }).filter((p) => named(p.title, who));
}
/** The one picture people chose to show a name by, mostly somebody alone; it is also known there who is a person. */
async function portrait(wanted, o, subject = wanted) {
  const who = nameIn(subject);
  if (!who) return [];
  const j = await ask(WIKIDATA, { action: "wbgetentities", format: "json", formatversion: "2", sites: "enwiki", titles: who, props: "claims" }, o);
  const claims = Object.values(j.entities ?? {})[0]?.claims ?? {}, value = (c) => c?.mainsnak?.datavalue?.value, file = value((claims.P18 ?? []).find((c) => c.rank === "preferred") ?? claims.P18?.[0]);
  if (!file) return [];
  const person = (claims.P31 ?? []).some((c) => value(c)?.id === "Q5");
  return files(await ask(COMMONS, { action: "query", format: "json", formatversion: "2", titles: `File:${file}`, ...imageinfo }, o), { title: who, person, sure: true, worth: 1 });
}
/** Animals and plants by their exact name, seen outdoors by people: the best liked photos of that kind. */
async function nature(wanted, o, subject) {
  if (nameIn(subject) || IMAGINED.test(subject)) return []; // its "dragons" are lizards
  const thing = mainThing(subject), kinds = await ask(`${NATURE}taxa/autocomplete`, { q: thing, per_page: "30" }, o);
  const plural = (s) => plain(s).toLowerCase().split(" ").map(stem).join(" "), kind = (kinds.results ?? []).find((k) => plural(k.preferred_common_name) === plural(thing));
  if (!kind) return [];
  const seen = { taxon_id: String(kind.id), photo_license: "cc0,cc-by,cc-by-sa", photos: "true", order_by: "votes", per_page: "15" };
  // The animal itself, as people noted it: without that the first "tiger" is a footprint in the sand. Plants carry no such note.
  const alive = await ask(`${NATURE}observations`, { ...seen, term_id: "22", term_value_id: "24" }, o), j = alive.results?.length ? alive : await ask(`${NATURE}observations`, seen, o);
  return (j.results ?? []).map((r) => ({ r, p: r.photos?.[0] })).filter(({ p }) => p?.url && p.original_dimensions).map(({ r, p }, at) => ({ title: kind.preferred_common_name, sure: true, at, worth: 0.6, url: p.url.replace("/square.", "/original."), small: p.url.replace("/square.", "/medium."), width: p.original_dimensions.width, height: p.original_dimensions.height, by: plain(r.user?.name || r.user?.login).slice(0, 60), licence: String(p.license_code ?? "").toUpperCase(), about: kind.name, from: "iNaturalist" }));
}
/** The picture on top of the article of exactly that name, from the part of Wikipedia that still answers when its search is too busy. */
async function summary(wanted, { fetch, signal }, subject) {
  const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent((nameIn(subject) ?? mainThing(subject).replace(/^./, (c) => c.toUpperCase())).replace(/ /g, "_"))}`, { headers: { "user-agent": AGENT, accept: "application/json" }, signal });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`answer ${r.status}`);
  const j = await r.json(), i = j.originalimage, file = String(i?.source ?? "").replace(/\?.*$/, "");
  if (j.type !== "standard" || !/\/wikipedia\/commons\/.*\.(?:jpe?g|png)$/i.test(file)) return []; // only free pictures
  return [{ title: j.title, person: LIVED.test(j.description ?? ""), sure: true, at: 0, worth: 0.2, url: i.width > WIDE ? smaller(file).replace(/\/\d+px-(?=[^/]+$)/, `/${WIDE}px-`) : file, small: j.thumbnail?.source, width: i.width, height: i.height, from: "Wikimedia Commons" }];
}
/** Somebody named who does something: "Messi celebrating a goal". The picture a name is shown by is then not yet the right one. */
const acts = (subject) => { const who = nameIn(subject); return !!who && searchWords(String(subject).slice(who.length)).length > 2; };
/** Every picture of the photo store, not only the honoured ones: a whole scene, or a thing nobody has seen, is rare among those. */
async function anywhere(wanted, o, subject = wanted) {
  const thing = mainThing(subject), made = IMAGINED.test(subject);
  const who = nameIn(subject), doing = acts(subject);
  if ((who && !doing) || (!who && !made && thing === wanted)) return [];
  const look = async (words, worth) => files(await ask(COMMONS, { ...wiki, gsrsearch: `filetype:bitmap ${words}`, gsrnamespace: "6", gsrlimit: "12", ...imageinfo }, o), { worth });
  if (made && thing === wanted) return look(`intitle:${thing.split(" ").at(-1)} intitle:statue`, 0.7); // nobody has photographed one
  if (who) return (await look(wanted, 1.1)).filter((p) => named(p.title, subject)); // "Messi celebrating a goal": the name alone finds a portrait (31 Dec 2026)
  const here = await look(wanted, 0.7);
  return here.length || thing === wanted ? here : look(thing, 0.3);
}
async function openverse(wanted, o, subject = wanted) {
  const j = await ask(OPENVERSE, { q: wanted, page_size: "12", size: "large", ...(!IMAGINED.test(subject) && { category: "photograph" }), license: "by,by-sa,cc0,pdm", mature: "false" }, o);
  return (j.results ?? []).filter((p) => !p.mature && /^(?:jpe?g|png)$/i.test(p.filetype ?? "jpg")).map((p, at) => ({ title: p.title ?? "", at, worth: 0, url: smaller(p.url), small: p.thumbnail, width: p.width, height: p.height, by: p.creator, licence: `CC ${String(p.license).toUpperCase()}`, about: (p.tags ?? []).map((t) => t.name).join(" "), from: p.source === "flickr" ? "Flickr" : "Openverse" }));
}
/** The web's own picture search: what no free store keeps, such as a figure or a thing from a film, or a famous painting. One plain page is asked for,
 * with the same name as everywhere else; a page without results (also one that wants a person to prove something) counts as nothing, and is never got round. */
const WEB = "https://www.bing.com/images/search", unescaped = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export function webPictures(page) {
  const out = [];
  for (const m of String(page ?? "").matchAll(/class="iusc"[^>]*? m="([^"]+)"[^>]*? href="([^"]+)"/g)) {
    try {
      const j = JSON.parse(unescaped(m[1])), size = /exph=(\d+)&expw=(\d+)/.exec(unescaped(m[2]));
      if (!size || !/^https:\/\/[^\s"<>]+$/.test(j.murl ?? "") || !/^https:\/\//.test(j.turl ?? "")) continue;
      out.push({ title: plain(j.t).slice(0, 120), at: out.length, worth: 0.8, web: true, url: smaller(j.murl), small: j.turl, width: Number(size[2]), height: Number(size[1]), from: /^https?:\/\/([^/]+)/.exec(j.purl ?? j.murl)?.[1]?.replace(/^www\./, "") ?? "the web" });
    } catch { /* one entry that is no picture */ }
  }
  return out;
}
/** Everyday scenes ("a boy doing his homework") are nearly all from picture agencies, whose pictures carry watermarks: then the pictures that are free to use are asked for as well. */
const FEW = 6, FREE = "+filterui:license-L2_L3_L4_L5_L6_L7";
async function web(wanted, { fetch, signal, shape }, subject = wanted) {
  const found = await searched(subject, { fetch, signal, shape });
  if (!found.length || found.filter(usable).length >= FEW) return found;
  return [...found, ...await searched(subject, { fetch, signal, shape, only: FREE }).catch(() => [])];
}
async function searched(subject, { fetch, signal, shape, only = "" }) {
  const r = await fetch(`${WEB}?${new URLSearchParams({ q: plain(subject).slice(0, 100), qft: `+filterui:imagesize-large${only}${shape ? `+filterui:aspect-${shape}` : ""}`, form: "IRFLTR", adlt: "strict", first: "1" })}`, { headers: { "user-agent": AGENT, "accept-language": "en-US,en;q=0.9" }, signal });
  if (!r.ok) throw new Error(`answer ${r.status}`);
  return webPictures(await r.text());
}
/** The same Wikimedia copy in another width; the sizes are fixed ones. */
const copyOf = (thumb, width) => (thumb ? String(thumb).replace(/\/\d+px-/, `/${width}px-`) : undefined);
/** Wikimedia keeps smaller copies of its pictures. */
export const smaller = (url) => String(url).replace(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/(\w)\/(\w\w)\/([^/?]+\.(?:jpe?g|png))$/i, (_, a, b, c, d) => `${a}/thumb/${b}/${c}/${d}/${WIDE}px-${d}`);

openverse.spare = drawer.spare = true;
export const SOURCES = { commons: commons("Featured pictures on Wikimedia Commons|Quality images", 1.2), anywhere, web, article, inside, summary, portrait, drawer, nature, openverse };

/** The best pictures for the subject, best first. Waits for all sources a short time, longer while nothing fits well, and longest while none has anything. */
export async function findPictures(subject, { fetch = globalThis.fetch, signal, sources = SOURCES, enough = ENOUGH_MS, patient = RIGHT_MS, last = SEARCH_MS, spare = SPARE_MS, thorough = false, log, failed = [], shape } = {}) {
  const wanted = searchWords(subject), found = [], timeout = AbortSignal.any([AbortSignal.timeout(last), ...(signal ? [signal] : [])]);
  if (UNFIT.test(subject)) return [];
  const best = () => found.map((p) => ({ ...p, score: score(p, wanted, IMAGINED.test(subject)) })).filter((p) => fits(p.title, wanted) > 0 || p.from !== "Wikipedia").sort((a, b) => b.score - a.score);
  const shaped = () => { const all = best(), fit = all.filter((p) => !shape || (shape === "tall" ? p.height > p.width * 1.1 : p.width > p.height * 1.1)); return fit.length ? fit : all; }; // "in portrait": an upright picture, if there is one
  let some, right; const first = new Promise((ok) => { some = ok; }), good = new Promise((ok) => { right = ok; });
  let others = Object.values(sources).filter((s) => !s.spare).length, alone; const quiet = new Promise((ok) => { alone = ok; });
  if (!others) alone();
  const all = Promise.all(Object.entries(sources).map(async ([key, look]) => {
    try {
      if (look.spare && !thorough) { await Promise.race([quiet, new Promise((ok) => setTimeout(ok, spare).unref?.())]); if (found.some((p) => p.sure || fits(p.title, wanted) > 0.6)) return; }
      const here = (await look(wanted, { fetch, signal: timeout, shape }, subject)).filter(usable);
      found.push(...here);
      if (here.length) some();
      if (here.some((p) => (p.sure && !acts(subject)) || fits(p.title, wanted) > 0.6)) right();
      log?.(`drawing: ${here.length} pictures from ${key}`);
    } catch (e) { failed.push(e.message); log?.(`drawing: ${key} gave nothing: ${e.message}`); } finally { if (!look.spare && --others === 0) alone(); }
  }));
  const timers = [], after = (ms) => new Promise((ok) => { timers.push(setTimeout(ok, ms)); });
  const short = after(enough), patience = after(Math.max(enough, patient));
  await Promise.race([all, short]);
  await Promise.race([all, good, patience]); // only an arctic fox so far, for a red one: the others may have better (30 Dec 2026)
  await Promise.race([all, first]);
  timers.forEach(clearTimeout);
  return shaped();
}

/** Its bytes, or null. `small`: the little copy it is judged by. */
export async function fetchPicture(picture, { fetch = globalThis.fetch, signal, small = false, wait = LAST_MS } = {}) {
  const r = await fetch(small ? picture.small ?? picture.url : picture.url, { headers: { "user-agent": AGENT }, signal: AbortSignal.any([AbortSignal.timeout(wait), ...(signal ? [signal] : [])]) });
  if (!r.ok || !/^image\/(?:jpeg|png)/.test(r.headers.get("content-type") ?? "")) return null;
  const b = Buffer.from(await r.arrayBuffer());
  return b.length > 3000 && b.length < BIGGEST ? b : null;
}
