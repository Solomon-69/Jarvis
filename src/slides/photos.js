// Photos for a presentation, from Wikipedia and Wikimedia Commons: free to use, with the name of whoever took them. The archive lets a visitor who
// leaves no address ask ten questions a minute (mediawiki.org, Wikimedia APIs/Rate limits), so all photos of a talk are asked for at once: one
// question for the pictures in the Wikipedia articles, one for who took them. An article whose top picture is no use gives another of its own. Only what
// has no article is searched for: the search is the one part that is often "too busy" (27 Dec 2026).
import { imageSize } from "../vision/grounding.js";

const WIKI = "https://en.wikipedia.org/w/api.php", COMMONS = "https://commons.wikimedia.org/w/api.php", HEADERS = { "user-agent": "Jarvis/1.0 (presentation maker)" };
const LONG = 900, SHORT = 600, WIDTH = 1280, MOST_BYTES = 6_000_000, SEARCHES = 6, OTHERS = 4, WAIT_MS = 45_000, AGAIN_MS = 5000;
const NOT_A_PHOTO = /\b(?:map|flag|logo|icon|diagram|chart|graph|coat of arms|emblem|insignia|seal|locator|scheme|plan|stamp|poster|cover|screenshot|signature|banner|collage|montage)\b/i;
const DRAWN = /\b(?:painting|drawing|engraving|lithograph|etching|watercolou?r|woodcut|art project|illustration|model|replica)\b/i;
const INFO = { prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(WIDTH), iiextmetadatafilter: "Artist|LicenseShortName|ImageDescription" };
const plain = (html) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&(?:quot|#34);/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const nameOf = (title) => String(title ?? "").replace(/^File:/, "").replace(/_/g, " ");
const same = (s) => nameOf(s).trim().toLowerCase();

async function ask(base, params, get, signal) {
  for (let n = 0; ; n++) {
    const r = await get(`${base}?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params })}`, { headers: HEADERS, signal });
    const answer = r.ok ? await r.json() : null, busy = /busy|ratelimited|maxlag/.test(answer?.error?.code ?? ""); // said in an answer that looks good
    if (answer && !answer.error) return answer.query ?? {};
    if ((r.status !== 429 && !busy) || n === 1) throw new Error(busy ? "the photo search is too busy now: name another Wikipedia article" : r.status === 429 ? "the photo archive asks for a minute's pause" : `the photo archive answered ${answer?.error?.code ?? r.status}`);
    const wait = (Number(r.headers?.get?.("retry-after")) || 0) * 1000 || AGAIN_MS;
    await new Promise((go, no) => { const t = setTimeout(go, wait); signal?.addEventListener("abort", () => { clearTimeout(t); no(new Error("the photo archive asks for a minute's pause")); }, { once: true }); });
  }
}

/** What can be used of the answers: a real photo, large enough, not a drawing of a flag or a map; in the order of the search. */
export function usable(pages = []) {
  return pages.slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).flatMap((p) => {
    const i = p.imageinfo?.[0], name = nameOf(p.title), m = i?.extmetadata ?? {};
    if (!i || !/^image\/(?:jpeg|png)$/.test(i.mime) || Math.max(i.width, i.height) < LONG || Math.min(i.width, i.height) < SHORT || NOT_A_PHOTO.test(name)) return [];
    const artist = plain(m.Artist?.value).slice(0, 60) || "unknown", licence = plain(m.LicenseShortName?.value) || "Wikimedia Commons";
    return [{ name, url: i.thumburl ?? i.url, page: i.descriptionurl, credit: `${artist}, ${licence}`, alt: plain(m.ImageDescription?.value).slice(0, 200) || name.replace(/\.\w+$/, "") }];
  });
}

const namesOf = (title) => title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
/** The names of pictures that can be photos of `title`, those with most of its words first. */
function likely(title, names) {
  const ws = namesOf(title), hits = (n) => ws.filter((w) => n.toLowerCase().includes(w)).length;
  return names.map(nameOf).filter((n) => /\.(?:jpe?g|png)$/i.test(n) && !NOT_A_PHOTO.test(n) && !DRAWN.test(n)).map((n) => ({ n, hits: hits(n) })).filter((x) => x.hits).sort((a, b) => b.hits - a.hits).map((x) => ({ name: x.n, sure: x.hits === ws.length }));
}

/** One question for all articles: words -> { title, lead: the picture at its top, which people chose to show the thing, more: others in it }. */
async function articles(all, get, signal) {
  const q = await ask(WIKI, { titles: all.join("|"), redirects: "1", prop: "pageimages|images", piprop: "name", pilicense: "free", pilimit: "50", imlimit: "500" }, get, signal);
  const to = new Map([...(q.normalized ?? []), ...(q.redirects ?? [])].map((x) => [same(x.from), x.to])), pages = new Map((q.pages ?? []).filter((p) => !p.missing).map((p) => [same(p.title), p]));
  const page = (w) => { let t = w; for (let n = 0; n < 3 && to.has(same(t)); n++) t = to.get(same(t)); return pages.get(same(t)); };
  return new Map(all.map((w) => [w, page(w)]).filter(([, p]) => p).map(([w, p]) => [w, { title: p.title, lead: p.pageimage ? nameOf(p.pageimage) : null, more: likely(p.title, (p.images ?? []).map((x) => x.title)).slice(0, OTHERS) }]));
}

/** What the archive knows of these pictures, fifty at a time: name -> photo. */
async function about(names, get, signal) {
  const out = new Map(), all = [...new Set(names)];
  for (let i = 0; i < all.length; i += 50) for (const p of usable((await ask(COMMONS, { titles: all.slice(i, i + 50).map((f) => `File:${f}`).join("|"), ...INFO }, get, signal)).pages)) out.set(same(p.name), p);
  return out;
}

async function load(p, get, signal) {
  let r = await get(p.url, { headers: HEADERS, signal });
  for (let n = 0; n < 2 && r.status === 429; n++) { await new Promise((go) => setTimeout(go, Math.min(6000, (Number(r.headers?.get?.("retry-after")) || 0) * 1000 || 1500))); r = await get(p.url, { headers: HEADERS, signal }); }
  if (!r.ok) throw new Error(`the photo ${p.name} did not come (${r.status})`);
  const data = Buffer.from(await r.arrayBuffer()), size = imageSize(data);
  if (!size || data.length > MOST_BYTES) throw new Error(`the photo ${p.name} cannot be used`);
  return { ...p, data, type: size.mime === "image/png" ? "png" : "jpg", width: size.width, height: size.height };
}

/** `wanted`: what each photo should show, best the name of a Wikipedia article ("Mount Etna"). Gives a Map words -> photo ({ data, type, width, height, credit,
 *  alt, name }) or an Error that says what to do. `used`: names of photos that are in the talk already, so that none comes twice. */
export async function photosFor(wanted, { used = new Set(), get = fetch, signal } = {}) {
  const all = [...new Set(wanted.map((w) => String(w).trim()).filter(Boolean))], out = new Map(), until = AbortSignal.any([AbortSignal.timeout(WAIT_MS), ...(signal ? [signal] : [])]);
  if (!all.length) return out;
  const failed = (w, e) => new Error(`“${w}”: ${until.aborted && !signal?.aborted ? "the photo archive took too long" : e.message}`), found = new Map();
  const maybe = new Map(), take = (w, p) => { used.add(p.name); found.set(w, p); };
  try {
    const known = await articles(all.slice(0, 50), get, until), info = known.size ? await about([...known.values()].flatMap((a) => [a.lead, ...a.more.map((m) => m.name)]).filter(Boolean), get, until) : new Map();
    const free = (name) => { const p = name && info.get(same(name)); return p && !used.has(p.name) ? p : null; };
    for (const [w, a] of known) { const p = free(a.lead); if (p) take(w, p); }
    for (const [w, a] of known) if (!found.has(w)) { const p = a.more.filter((m) => m.sure).map((m) => free(m.name)).find(Boolean), q = a.more.map((m) => free(m.name)).find(Boolean); if (p) take(w, p); else if (q) maybe.set(w, q); }
  } catch (e) { for (const w of all) out.set(w, failed(w, e)); return out; }
  let left = SEARCHES;
  for (const w of all.filter((x) => !found.has(x))) {
    if (left-- <= 0) { out.set(w, new Error(`too many photos without a Wikipedia article: name the article, for example “${w.split(" ").slice(0, 2).join(" ")}”`)); continue; }
    const other = () => { const p = maybe.get(w); return p && !used.has(p.name) ? p : null; };
    try {
      const p = usable((await ask(COMMONS, { generator: "search", gsrnamespace: "6", gsrlimit: "12", gsrsearch: `${w} filetype:bitmap`, ...INFO }, get, until)).pages).filter((x) => !used.has(x.name)).sort((a, b) => DRAWN.test(a.name) - DRAWN.test(b.name))[0] ?? other();
      if (p) take(w, p); else out.set(w, new Error(`no free photo of “${w}”: use the name of a Wikipedia article, or leave the photo out`));
    } catch (e) { const p = other(); if (p) take(w, p); else out.set(w, failed(w, e)); }
  }
  const line = [...found]; // four at a time: the archive refuses a visitor who takes many at once
  await Promise.all(Array.from({ length: 4 }, async () => { for (let next; (next = line.shift());) { const [w, p] = next; out.set(w, await load(p, get, until).catch((e) => failed(w, e))); } }));
  return out;
}
