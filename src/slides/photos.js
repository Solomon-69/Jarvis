// Photos for a presentation, from Wikipedia and Wikimedia Commons: free to use, with the name of whoever took them. The archive lets a visitor who
// leaves no address ask ten questions a minute (mediawiki.org, Wikimedia APIs/Rate limits), so all photos of a talk are asked for at once: one
// question for the pictures at the top of the Wikipedia articles, one for who took them. An article whose top picture is no use gives another of its own
// pictures. Only what has no article is searched for: the search is the one part that is often "too busy" (27 Dec 2026).
import { imageSize } from "../vision/grounding.js";

const WIKI = "https://en.wikipedia.org/w/api.php", COMMONS = "https://commons.wikimedia.org/w/api.php", HEADERS = { "user-agent": "Jarvis/1.0 (presentation maker)" };
const LONG = 900, SHORT = 600, WIDTH = 1280, MOST_BYTES = 6_000_000, SEARCHES = 6, WAIT_MS = 45_000, AGAIN_MS = 5000;
const NOT_A_PHOTO = /\b(?:map|flag|logo|icon|diagram|chart|graph|coat of arms|seal|locator|scheme|plan|stamp|poster|cover|screenshot|signature|banner|collage|montage)\b/i;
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

/** The picture at the top of each article: words -> name of the file. People chose it to show the thing. */
async function leads(all, get, signal) {
  const q = await ask(WIKI, { titles: all.join("|"), redirects: "1", prop: "pageimages", piprop: "name", pilicense: "free", pilimit: "50" }, get, signal);
  const to = new Map([...(q.normalized ?? []), ...(q.redirects ?? [])].map((x) => [same(x.from), x.to])), file = new Map((q.pages ?? []).filter((p) => p.pageimage).map((p) => [same(p.title), nameOf(p.pageimage)]));
  const real = new Set((q.pages ?? []).filter((p) => !p.missing).map((p) => same(p.title)));
  const last = (w) => { let t = w; for (let n = 0; n < 3 && to.has(same(t)); n++) t = to.get(same(t)); return t; }, follow = (w) => file.get(same(last(w)));
  return { top: new Map(all.map((w) => [w, follow(w)]).filter(([, f]) => f)), article: new Map(all.map((w) => [w, last(w)]).filter(([, t]) => real.has(same(t)))) };
}

/** Other pictures of the same article: { sure: its name has every word of the title, maybe: some of them }. No paintings: they show it as it once was. */
async function within(title, used, get, signal) {
  const words = title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2), hits = (p) => words.filter((w) => p.name.toLowerCase().includes(w)).length;
  const all = usable((await ask(WIKI, { titles: title, redirects: "1", generator: "images", gimlimit: "50", ...INFO }, get, signal)).pages).filter((p) => !used.has(p.name) && !DRAWN.test(p.name));
  const best = all.map((p) => ({ p, n: hits(p) })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0];
  return { sure: best?.n === words.length ? best.p : null, maybe: best?.p ?? null };
}

async function load(p, get, signal) {
  const r = await get(p.url, { headers: HEADERS, signal });
  if (!r.ok) throw new Error(`the photo ${p.name} did not come (${r.status})`);
  const data = Buffer.from(await r.arrayBuffer()), size = imageSize(data);
  if (!size || data.length > MOST_BYTES) throw new Error(`the photo ${p.name} cannot be used`);
  return { ...p, data, type: size.mime === "image/png" ? "png" : "jpeg", width: size.width, height: size.height };
}

/** `wanted`: what each photo should show, best the name of a Wikipedia article ("Mount Etna"). Gives a Map words -> photo ({ data, type, width, height, credit,
 *  alt, name }) or an Error that says what to do. `used`: names of photos that are in the talk already, so that none comes twice. */
export async function photosFor(wanted, { used = new Set(), get = fetch, signal } = {}) {
  const all = [...new Set(wanted.map((w) => String(w).trim()).filter(Boolean))], out = new Map(), until = AbortSignal.any([AbortSignal.timeout(WAIT_MS), ...(signal ? [signal] : [])]);
  if (!all.length) return out;
  const failed = (w, e) => new Error(`“${w}”: ${until.aborted && !signal?.aborted ? "the photo archive took too long" : e.message}`), found = new Map();
  let article = new Map();
  try {
    const lead = await leads(all.slice(0, 50), get, until), top = lead.top;
    article = lead.article;
    if (top.size) {
      const info = new Map(usable((await ask(COMMONS, { titles: [...new Set(top.values())].map((f) => `File:${f}`).join("|"), ...INFO }, get, until)).pages).map((p) => [same(p.name), p]));
      for (const [w, f] of top) { const p = info.get(same(f)); if (p && !used.has(p.name)) { used.add(p.name); found.set(w, p); } }
    }
  } catch (e) { for (const w of all) out.set(w, failed(w, e)); return out; }
  let left = SEARCHES;
  for (const w of all.filter((x) => !found.has(x))) {
    if (left-- <= 0) { out.set(w, new Error(`too many photos without a Wikipedia article: name the article, for example “${w.split(" ").slice(0, 2).join(" ")}”`)); continue; }
    const take = (p) => { used.add(p.name); found.set(w, p); };
    let own = null;
    try {
      own = article.has(w) ? await within(article.get(w), used, get, until) : null;
      if (own?.sure) { take(own.sure); continue; }
      const p = usable((await ask(COMMONS, { generator: "search", gsrnamespace: "6", gsrlimit: "12", gsrsearch: `${w} filetype:bitmap`, ...INFO }, get, until)).pages).filter((x) => !used.has(x.name)).sort((a, b) => DRAWN.test(a.name) - DRAWN.test(b.name))[0];
      if (p ?? own?.maybe) take(p ?? own.maybe); else out.set(w, new Error(`no free photo of “${w}”: use the name of a Wikipedia article, or leave the photo out`));
    } catch (e) { if (own?.maybe) take(own.maybe); else out.set(w, failed(w, e)); }
  }
  await Promise.all([...found].map(async ([w, p]) => out.set(w, await load(p, get, until).catch((e) => failed(w, e)))));
  return out;
}
