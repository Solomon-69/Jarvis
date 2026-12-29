// Pages read behind the one in front, many at once (native-tools/look-up.js): opened in one go, each read as soon as it stands, and closed again. Four places
// with their hours and prices took 32 pages one after another and 106 s (c1, 28 Dec 2026). Only in Safari, where Jarvis may already talk to it.
import { brief } from "./brief.js";
import { place, placesOn } from "./facts.js";
import { enough, isGone, nextLinks, searchSite } from "./next-links.js";
import { asSaid, paperText, priceList } from "./papers.js";

const FIRST_MS = 500, AGAIN_MS = 150, PAGE_AGAIN_MS = 450, SEARCH_AGAIN_MS = 900, LAST_MS = 7000, STANDS_MS = 1500, LITTLE = 200, READY = 800, EACH_NAME = 2, MOST = 8, OWN_PAGE = 450, MORE_MS = 4000, WHOLE_MS = 8500, LEAD = 10, HANGS_MS = 1200, READ_MS = 5500;
/** Of 348 searches 82 never counted as arrived, and a run with such a search took 10.8 s instead of 2.7 s (28 and 29 Dec 2026). The same search is there after
 * 1.6 s alone and after 5.2 s beside three others: each page that hangs held up the reading of all for a second, and text that ticks never stood still. */
const QUIET_MS = 1200, GROWN = 0.05, AT_ONCE = 4, ASIDE = 2, ASIDE_S = 3, SOURCE_MS = 2500, BLANK_MS = 4500;
const quoted = (s) => `"${String(s).replace(/["\\\r\n]/g, "")}"`, host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const plain = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Facts that have several values (an adult and a child, summer and winter), and that the place itself knows best. */
const OFFICIAL = /\b(?:hours|opening|times|open|price|prices|cost|costs|fee|fare|ticket|tickets|admission|phone|telephone|address)\b/i;

/** What was found, by the facts it answers. */
const told = (o) => ({ lines: brief(o.facts, o.found), none: o.facts.filter((_, i) => !o.found[i]) });

/** One name: what its page says so far. */
export class One {
  constructor(name, facts, url) { Object.assign(this, { name, facts, url, text: "", still: 0, found: facts.map(() => null), done: false, at: null, pages: [] }); }
  find(text) { return this.facts.map((f) => (OFFICIAL.test(f) && placesOn(text, f)) || place(text, this.name, f)); }
  /** Takes the text of the page as it is now. It is over when everything is there and stays, or when the page stands still. */
  read(text, tab, since) {
    const t = String(text ?? "");
    if (!t.trim()) return;
    const same = t === this.text, before = this.found, grown = Math.abs(t.length - this.text.length) > this.text.length * GROWN;
    this.still = same ? this.still + 1 : 0;
    if (!same) { this.text = t; const found = this.find(t); this.stays = found.every((f, i) => f && f === this.found[i]); this.found = found; }
    if (tab) this.at = tab.url;
    if (this.newAt === undefined || grown || this.found.some((f, i) => f !== before[i])) this.newAt = since;
    this.done = this.nothingNew(since) || (since >= STANDS_MS && t.length > READY && this.facts.every((f, i) => enough(f, this.found[i]))) || this.stays || (same && (this.found.every(Boolean) || ((t.length > LITTLE || this.still > 2) && since >= STANDS_MS)));
  }
  /** A clock, a counter or changing advertisements: the text is another one each time, but it says nothing more about what was asked. */
  nothingNew(since) { return this.text.length > LITTLE && since >= STANDS_MS && since - this.newAt >= QUIET_MS; }
  /** `search`: only what the search itself says, while the pages are still being read. */
  say(n, search = false) {
    const where = /\/\/(?:www\.)?google\./.test(this.at ?? "") || !this.at ? this.url : this.at, more = search ? [] : this.pages.filter((p) => p.text && p.found.some(Boolean)).map((p) => p.say(" "));
    if (!this.text && !more.length) return `${n}. ${this.name} (${where}): the page could not be read`;
    const { lines, none } = told(this), left = none.filter((f) => search || !this.pages.some((p) => p.found[p.facts.indexOf(f)]));
    return [`${n}. ${this.name} (${where.includes("google.") ? "the search" : where})`, ...lines, ...more, ...(left.length ? [`   not on ${more.length ? "these pages" : "that page"}: ${left.join(", ")}`] : [])].join("\n");
  }
}

/** What the pages of a name say beyond what was told of it before, or null. */
export function newsOf(o, known, n) {
  const more = o.pages.filter((p) => p.text && p.found.some(Boolean)).map((p) => [p, brief(p.facts, p.found, known)]).filter(([, l]) => l.length);
  return more.length ? [`${n}. ${o.name}`, ...more.flatMap(([p, l]) => [`   ${p.at ?? p.url}`, ...l])].join("\n") : null;
}

/** Names of whose pages not one could be read: { name, urls }. What was written of them rests on the search alone. */
export const unread = (all) => all.filter((o) => !o.pages.some((p) => p.text)).map((o) => ({ name: o.name, urls: o.pages.map((p) => p.url) }));

/** One page by its address: what it says of each fact. */
export class PageOne extends One {
  constructor(url, facts) { super(host(url), facts, url); }
  find(text) { return this.facts.map((f) => placesOn(text, f, OWN_PAGE)); }
  /** A page that says everything is over at once, without a second look. */
  read(text, tab, since) { super.read(text, tab, since); if (this.text.length > READY && this.facts.every((f, i) => enough(f, this.found[i]))) this.done = true; }
  say(n) {
    const inner = n === " ", head = inner ? `   ${this.at ?? this.url}` : `${n}. ${this.at ?? this.url}${this.title ? ` “${this.title.slice(0, 70)}”` : ""}`, more = this.pages.filter((p) => p.text && p.found.some(Boolean));
    if (!this.text && !more.length) return `${head}: the page could not be read`;
    const { lines, none } = told(this), left = none.filter((f) => !more.some((p) => p.found[p.facts.indexOf(f)]));
    return [head, ...lines, ...more.map((p) => p.say(" ")), ...(left.length && !inner ? [`   not on ${more.length ? "these pages" : "that page"}: ${left.join(", ")}`] : [])].join("\n");
  }
}

// A private window tells nobody its addresses or texts, so nothing could be read in it, and a window that shows only the start page may be one: then
// Jarvis takes a window of its own, which goes again as a whole.
const OPEN = (urls) => `tell application "Safari"
set all to {${urls.map(quoted).join(", ")}}
set w to missing value
repeat with x in windows
try
set u to URL of current tab of x
if u is not missing value and u starts with "http" then
set w to contents of x
exit repeat
end if
end try
end repeat
if w is missing value then
make new document with properties {URL:item 1 of all}
set n to id of front window
set f to 1
set k to 2
else
set n to id of w
set f to (count of tabs of w) + 1
set k to 1
end if
repeat with i from k to count of all
make new tab at end of tabs of window id n with properties {URL:item i of all}
end repeat
return (n as text) & "," & f & "," & (k - 1)
end tell`;
/** More tabs at the end of that window; answers with the place of the first. */
const ADD = (window, urls) => `tell application "Safari"
set more to {${urls.map(quoted).join(", ")}}
set f to (count of tabs of window id ${window}) + 1
repeat with u in more
make new tab at end of tabs of window id ${window} with properties {URL:(contents of u)}
end repeat
return f as text
end tell`;
/** The address and the title come before the text, so that of a page that hangs it is known at least which one it is.
 * One page that hangs is left out after a second: it held up the reading of all of them for 11 s, and nothing at all was read (Bristol, 28 Dec 2026). */
const READ = (window, at, seconds = 1) => `set o to ""
tell application "Safari"
${at.map((i) => `try
with timeout of ${seconds} seconds
set t to tab ${i} of window id ${window}
set u to URL of t
if u is missing value then set u to ""
set o to o & u & (character id 2) & (name of t)
set x to text of t
if x is missing value then set x to ""
set o to o & (character id 2) & x
end timeout
end try
set o to o & (character id 1)`).join("\n")}
end tell
return o`;
const SOURCES = (window, at) => `set o to ""
tell application "Safari"
${at.map((i) => `try
with timeout of 1 seconds
set o to o & (source of tab ${i} of window id ${window})
end timeout
end try
set o to o & (character id 1)`).join("\n")}
end tell
return o`;
const CLOSE = (window, tabs) => `set n to 0
tell application "Safari"
${[...tabs].reverse().map((t) => `try
if (count of tabs of window id ${window}) > 1 and URL of tab ${t.index} of window id ${window} is ${quoted(t.url)} then
close tab ${t.index} of window id ${window}
set n to n + 1
end if
end try`).join("\n")}
end tell
return n as text`;
/** All of them in one go, by their places: only while the window has exactly the tabs it had plus these, so that no tab can have moved. A page that sent
 * itself on to another address is closed with the others then (28 Dec 2026: one stayed, and was taken for the user's). */
const CLOSE_ROW = (window, first, last) => `tell application "Safari"
if (count of tabs of window id ${window}) is not ${last} then return "no"
close (tabs ${first} thru ${last} of window id ${window})
return "yes"
end tell`;
/** A window that Jarvis made for them and that holds nothing else goes as a whole. */
const CLOSE_WINDOW = (window, count) => `tell application "Safari"
if (count of tabs of window id ${window}) is not ${count} then return "no"
close window id ${window}
return "yes"
end tell`;
const CLOSE_OWN = (window, urls) => `tell application "Safari"
if (count of tabs of window id ${window}) is 1 and {${urls.map(quoted).join(", ")}} contains (URL of tab 1 of window id ${window}) then close window id ${window}
end tell`;

/** Opens these addresses at the end of a window, all in one go, without leaving the tab in front: { window, first, own }. */
export async function openAll(urls, { script }) {
  const at = /^(\d+),(\d+),(\d)$/.exec(String(await script(OPEN(urls), { timeout: 5000 })).trim());
  if (!at) throw new Error("the pages could not be opened");
  return { window: Number(at[1]), first: Number(at[2]), own: at[3] === "1" };
}
/** Closes these tabs again ({ index, url }), each only while it still shows what was read in it; a window of Jarvis's own goes with its last one. */
export async function closeAll({ window, own, first }, tabs, { script }) {
  const at = tabs.map((t) => t.index).sort((a, b) => a - b), row = at.at(-1) - at[0] === at.length - 1 && at[0] >= first;
  if (row && String(await script(own && at[0] === 1 ? CLOSE_WINDOW(window, at.length) : CLOSE_ROW(window, at[0], at.at(-1)), { timeout: 4000 }).catch(() => "")).trim() === "yes") return;
  await script(CLOSE(window, tabs), { timeout: 4000 }).catch(() => {});
  if (own) await script(CLOSE_OWN(window, tabs.map((t) => t.url)), { timeout: 2000 }).catch(() => {});
}

const rootOf = (o) => { while (o.of) o = o.of; return o; }, depthOf = (o) => (o.of ? 1 + depthOf(o.of) : 0);
/** What nobody has said yet of the place whose page this is: another page of the same site counts too. */
const missingOn = (o, all) => { const same = all.filter((p) => p instanceof PageOne && host(p.at ?? p.url) === host(o.at ?? o.url)); return rootOf(o).facts.filter((f) => OFFICIAL.test(f) && !same.some((p) => enough(f, p.found[p.facts.indexOf(f)]))); };
/** What a page is to lead on for: of a name's page only what nobody said at all, the search included; each step more takes 2 s. */
const openOn = (o, all) => { const root = rootOf(o), gaps = root instanceof PageOne ? null : gapsOf(root); return missingOn(o, all).filter((f) => !gaps || gaps.includes(f)); };
/** A name is finished when the site that the search puts first has said everything; nobody waits for the other pages about it then. */
const settled = (o, all) => { const top = rootOf(o).top; return !!top && top.done && !missingOn(top, all).length; };

/** Has the search itself said everything well enough to begin with? */
const says = (o) => o.done || (o.text.length > READY && o.facts.every((f, i) => enough(f, o.found[i])));

/** The words of a page from its source, for one that Safari gives no text of. */
export function sourceWords(html) {
  return String(html ?? "").slice(0, 900_000).replace(/<!--[\s\S]*?-->|<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<(?:br|\/?(?:p|div|li|ul|ol|tr|table|h[1-6]|section|article|dt|dd|header|footer))\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&(?:pound|#163);/g, "£").replace(/&(?:euro|#8364);/g, "€").replace(/&(?:ndash|#8211);/g, "–").replace(/&#(\d{2,6});/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff))).replace(/&(?:quot|#39|apos);/g, "'").replace(/&amp;/g, "&").replace(/&\w+;/g, " ")
    .split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}
const isSearch = (url) => /\/\/(?:www\.)?google\.[\w.]+\/search/.test(url);

const EACH_SEEN_MS = 550, END_MS = 1700, LOOK_MS = 60;
/** Brings each page that has something to say to the front of its window, about half a second each; the places' own pages before the searches.
 * At the end those that were not seen yet still get their turn, for END_MS at most. */
export function walk(every, window, { script, show, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const done = new Set(); let until = Infinity, over = false;
  const next = () => { const some = every.filter((o) => o.text && !done.has(o) && Number(o.index) > 0); return some.find((o) => o instanceof PageOne) ?? some[0]; };
  const going = (async () => {
    await show().catch(() => {});
    while (now() < until) {
      const o = next();
      if (!o) { if (over) break; await wait(LOOK_MS); continue; }
      done.add(o);
      await script(`tell application "Safari" to set current tab of window id ${window} to tab ${o.index} of window id ${window}`, { timeout: 1500 }).catch(() => {});
      await wait(EACH_SEEN_MS);
    }
  })();
  return { seen: done, end: async () => { over = true; until = now() + END_MS; await going; } };
}

/** Pages all loading at once, each read as soon as it stands, and closed again unless they are to stay. Each leads on by itself, without waiting for the
 * others: a search to the best pages about its name, and a page that is gone or does not say the hours or prices to the page of its site that does. */
export async function readPages(all, { script, now, pause, signal, keep, last = LAST_MS, more = MORE_MS, whole = WHOLE_MS, log, soon, show = null, paper = paperText }) {
  const at = await openAll(all.map((o) => o.url), { script }), from = now(), every = [...all], seen = new Set(all.map((o) => o.url));
  all.forEach((o, i) => { o.index = at.first + i; o.from = from; });
  let searches = 0; const papers = [];
  /** A price list kept as a PDF: read beside the pages, without a tab. */
  const list = (o, url, missing) => {
    seen.add(url);
    papers.push(paper(url, { signal }).then((words) => {
      if (!words) return;
      const p = Object.assign(new PageOne(url, missing), { of: o, text: words, done: true, at: url });
      p.found = missing.map((f) => (/\b(?:hours|opening|times|open)\b/i.test(f) ? p.find(words)[missing.indexOf(f)] : asSaid(words)));
      rootOf(o).pages.push(p); log?.(`look_up: price list ${url.replace(/^https?:\/\/(?:www\.)?/, "").slice(0, 90)}`);
    }).catch(() => {}));
  };
  const common = shared(all.filter((o) => !(o instanceof PageOne)).map((o) => o.name));
  const blank = (o) => all.length === 1 && !(o instanceof PageOne) && !o.text; // alone a search is there after 3.0 s at the latest (14 of 14)
  const open = () => every.filter((o) => !o.done && now() - from < whole && now() - o.from < (o.of ? more : blank(o) ? Math.min(last, BLANK_MS) : last) && !(o.of && settled(o, every)));
  const facts = (o) => o.facts.filter((f, k) => OFFICIAL.test(f) || !o.found[k]);
  /** The pages these ones lead to are opened at once, while the others are still loading. */
  const lead = async (some) => {
    const ask = some.filter((o) => (o instanceof PageOne ? depthOf(o) < (o.of && !(rootOf(o) instanceof PageOne) ? 2 : 1) && (!o.of || o === rootOf(o).top || rootOf(o) instanceof PageOne) && openOn(o, every).length && !every.some((p) => p !== o && p.of && !p.done && host(p.url) === host(o.at ?? o.url)) : o.found.some((f) => !f) || o.facts.some((f) => OFFICIAL.test(f))));
    if (!ask.length) return;
    const html = String(await script(SOURCES(at.window, ask.map((o) => o.index)), { timeout: 4000 }).catch(() => "")).split("\u0001"), fresh = [];
    for (const [i, o] of ask.entries()) {
      const isPage = o instanceof PageOne, missing = isPage ? openOn(o, every) : facts(o);
      const links = isPage ? nextLinks(html[i], o.at ?? o.url, missing, seen) : bestLinks(html[i] ?? "", o.name, common).slice(0, all.length > MOST / EACH_NAME ? 1 : EACH_NAME);
      const way = links.length ? links : isPage && !o.of && isGone(o.title, o.text) && searches < 3 ? [searchSite(o.at ?? o.url, missing)].filter(Boolean) : [];
      if (!links.length && way.length) searches++;
      const pdf = isPage && papers.length < 3 ? priceList(html[i], o.at ?? o.url, missing, seen) : null; if (pdf) list(o, pdf, missing);
      for (const u of way) if (!seen.has(u) && every.length + fresh.length < all.length + LEAD) { seen.add(u); const p = Object.assign(new PageOne(u, missing), { of: o }); if (!isPage) o.top ??= p; fresh.push(p); }
    }
    if (!fresh.length) return;
    const got = await script(ADD(at.window, fresh.map((p) => p.url)), { timeout: 5000 }).catch(() => "");
    if (!/^\d+$/.test(String(got).trim())) return;
    fresh.forEach((p, i) => { p.index = Number(got) + i; p.from = now(); rootOf(p).pages.push(p); every.push(p); });
  };
  const parade = show ? walk(every, at.window, { script, show }) : null; // the pages that are used are seen one after the other, while the rest still loads
  let leading = null, ended = false; const aside = new Set();
  /** What one script brought of these pages. */
  const take = (some, raw) => {
    const got = String(raw).split("\u0001");
    some.forEach((o, i) => {
      if (ended || o.done) return;
      const [url, title, text] = (got[i] ?? "").split("\u0002"), since = now() - o.from;
      if (text === undefined) { if (got.length > 1 || some.length > 1 || !raw) { o.hung = true; o.why = "hangs"; o.next = now() + (aside.has(o) ? HANGS_MS : 0); } return; }
      o.hung = false;
      if (!(o instanceof PageOne) && /^https?:/.test(url) && !isSearch(url)) { // a search that asks for a consent first says nothing, and behind the others nobody answers it
        o.why = `is at ${host(url)}`;
        if (o.elsewhere && since >= STANDS_MS) o.done = o.gone = true;
        o.elsewhere = true;
        return;
      }
      if (!url || !text) { o.why = "has no text"; return; }
      o.why = "goes on changing"; o.title = title; o.read(text, { url }, since); seen.add(url);
      if (o.still && isGone(title, text)) o.done = o.gone = true;
      if (o.done) o.over = now() - from;
      else o.next = now() + (o instanceof PageOne ? PAGE_AGAIN_MS : SEARCH_AGAIN_MS); // reading twelve tabs takes Safari 1.5 s: none is read again before it can have changed
    });
  };
  /** A page that hung, or has no text, by itself beside the others: with more time, and then by its source. */
  const alone = async (o) => {
    if (o.hung) take([o], await script(READ(at.window, [o.index], ASIDE_S), { timeout: ASIDE_S * 1000 + 1000 }).catch(() => ""));
    if (ended || o.text || o.done || o.elsewhere || o.sourced || now() - o.from < SOURCE_MS) return;
    o.sourced = true;
    const words = sourceWords(String(await script(SOURCES(at.window, [o.index]), { timeout: 2000 }).catch(() => "")).split("\u0001")[0]), found = words.length > READY ? o.find(words) : [];
    if (ended || o.text || !found.some(Boolean)) return;
    Object.assign(o, { text: words, found, done: true, over: now() - from });
  };
  const besides = () => {
    for (const o of open()) {
      if (aside.size >= ASIDE) return;
      if (aside.has(o) || o.text || o.next > now() || !(o.hung || (!o.sourced && now() - o.from >= SOURCE_MS))) continue;
      aside.add(o);
      alone(o).catch(() => {}).finally(() => aside.delete(o));
    }
  };
  /** The links of a search stand there before its text is at rest. Nobody waits for what leads on: the others are read meanwhile. */
  const leadOn = () => {
    if (now() - from >= whole - 1500) return;
    const over = every.filter((o) => !o.led && o.text && !(o.of && settled(o, every)) && (o.done || now() - o.from >= last || (!(o instanceof PageOne) && o.text.length > READY)));
    for (const o of over) o.led = true;
    if (!over.length) return;
    const mine = (leading ?? Promise.resolve()).then(() => lead(over)).catch(() => {}).finally(() => { if (leading === mine) leading = null; }); // one after the other: where new tabs stand is counted
    leading = mine;
  };
  try {
    for (let ms = FIRST_MS; open().length || (leading && now() - from < whole); ms = AGAIN_MS) {
      await (open().length ? pause(ms) : leading); signal?.throwIfAborted?.();
      besides();
      const free = open().filter((o) => !o.hung && !aside.has(o)), due = free.filter((o) => !(o.next > now())), some = due.length ? due : free.slice(0, 1);
      for (let i = 0; i < some.length; i += AT_ONCE) { // a few at a time: twelve that hang would take longer than the whole reading may, and then nothing of any is there
        const part = some.slice(i, i + AT_ONCE).filter((o) => !o.done && !aside.has(o));
        if (part.length) take(part, await script(READ(at.window, part.map((o) => o.index)), { timeout: READ_MS }).catch(() => ""));
        leadOn();
      }
      leadOn();
      if (soon && all.every(says) && open().length) { soon(); soon = null; }
    }
    if (papers.length) await Promise.race([Promise.all(papers), pause(Math.max(0, whole - (now() - from)))]);
  } finally {
    ended = true;
    await leading; // tabs that are being opened at this moment are closed with the others
    await parade?.end();
    log?.(`look_up: ${every.map((o) => `${o instanceof PageOne ? (o.at ?? o.url).replace(/^https?:\/\/(?:www\.)?/, "").slice(0, 60) : o.name} ${((o.from - from) / 1000).toFixed(1)}-${o.over ? (o.over / 1000).toFixed(1) : o.of && settled(o, every) ? "unneeded" : `never (${o.why ?? "was not read"})`}${missingOn(o, every).length ? ` without ${missingOn(o, every).join(", ")}` : ""}`).join("; ")}`);
    if (keep && show && Number(every[0]?.index) > 0) await script(`tell application "Safari" to set current tab of window id ${at.window} to tab ${every[0].index} of window id ${at.window}`, { timeout: 1500 }).catch(() => {}); // the page they asked for, in front
    const away = every.filter((o) => !keep || o.of); // a page nobody asked for never stays
    if (away.length) await closeAll(at, away.map((o) => ({ index: o.index, url: o.at ?? o.url })), { script }); // before the answer: Jarvis's book of what it opened looks at the tabs right after it
  }
}
/** The facts of a name or page that nobody has said well enough. */
export const gapsOf = (o) => o.facts.filter((f, i) => !enough(f, o.found[i]) && !o.pages.some((p) => enough(f, p.found[p.facts.indexOf(f)])));

const NEVER = /(?:^|\.)(?:google|gstatic|googleusercontent|youtube|facebook|instagram|tiktok|pinterest|reddit|x|twitter)\.\w/i, SELLERS = /tripadvisor|viator|getyourguide|klook|tiqets|headout|expedia|booking|musement|civitatis|groupon|wikipedia|guide|tours?\b|hotels?\b|hostel|blog|rent|trip|travel|tickets?\b|pass\b|day-?out|\w*mums?\b|museumsatlas|whichmuseum|weknow/i;
/** Words that several of the names have in common, mostly the city: "thisbristolmum.com" is not the page of the SS Great Britain (28 Dec 2026). */
export function shared(names) {
  const rows = names.map((n) => new Set(plain(n).split(" ")));
  return new Set(rows.flatMap((r) => [...r]).filter((w) => rows.filter((r) => r.has(w)).length > 1));
}
/** The best pages of a search for this name, from the page's own source: the place itself before those who sell tickets to it. `common`: words that say
 * nothing about it (shared); they count only when there is no other. */
export function bestLinks(html, name, common = new Set()) {
  const all = plain(name).split(" ").filter((w) => w.length > 3), rare = all.filter((w) => !common.has(w)), words = rare.length ? rare : all, seen = new Set(), found = [];
  for (const [, raw] of String(html).matchAll(/href="(https?:\/\/[^"]+)"/g)) {
    const url = raw.replace(/&amp;/g, "&").replace(/#.*$/, ""), h = host(url);
    if (!h || NEVER.test(h) || seen.has(url) || !/^[\x21-\x7e]+$/.test(url) || url.length > 300 || /\.(?:pdf|jpe?g|png|css|js)(?:$|\?)/i.test(url)) continue;
    seen.add(url);
    found.push({ url, h, score: words.filter((w) => plain(h).replace(/ /g, "").includes(w.slice(0, 6))).length * 2 - (SELLERS.test(h) ? 4 : 0) - found.length * 0.5 });
    if (found.length > 19) break;
  }
  const own = (f) => words.some((w) => plain(f.h).replace(/ /g, "").includes(w.slice(0, 6)));
  const early = found.slice(0, 8).filter((f) => !SELLERS.test(f.h)), first = early[0] && !own(early[0]) ? early.find(own) ?? early[0] : early[0]; // what the search puts first is mostly the place itself, but a stranger's page about it is not (Antwerp Zoo)
  const rest = found.filter((f) => f !== first).sort((a, b) => (b === early[0]) - (a === early[0]) || b.score - a.score); // and the first one is read too when its address does not carry the name (hrad.cz)
  return [...(first ? [first] : []), ...rest].slice(0, EACH_NAME).map((f) => f.url);
}
