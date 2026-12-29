// Pages read behind the one in front, many at once (native-tools/look-up.js): opened in one go, each read as soon as it stands, and closed again. Four places
// with their hours and prices took 32 pages one after another and 106 s (c1, 28 Dec 2026). Only in Safari, where Jarvis may already talk to it.
import { brief } from "./brief.js";
import { place, placesOn } from "./facts.js";
import { enough, isGone, nextLinks, searchSite } from "./next-links.js";
import { asSaid, paperText, priceList } from "./papers.js";

const FIRST_MS = 500, AGAIN_MS = 150, PAGE_AGAIN_MS = 450, SEARCH_AGAIN_MS = 900, LAST_MS = 7000, STANDS_MS = 1500, LITTLE = 200, READY = 800, EACH_NAME = 2, MOST = 8, OWN_PAGE = 450, MORE_MS = 4000, WHOLE_MS = 8500, LEAD = 10, HANGS_MS = 1200, READ_MS = 5500;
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
    const same = t === this.text;
    this.still = same ? this.still + 1 : 0;
    if (!same) { this.text = t; const found = this.find(t); this.stays = found.every((f, i) => f && f === this.found[i]); this.found = found; }
    if (tab) this.at = tab.url;
    this.done = this.stays || (same && (this.found.every(Boolean) || ((t.length > LITTLE || this.still > 2) && since >= STANDS_MS)));
  }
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
/** One page that hangs is left out after a second: it held up the reading of all of them for 11 s, and nothing at all was read (Bristol, 28 Dec 2026). */
const READ = (window, at) => `set o to ""
tell application "Safari"
${at.map((i) => `try
with timeout of 1 seconds
set t to tab ${i} of window id ${window}
set u to URL of t
if u is missing value then set u to ""
set x to text of t
if x is missing value then set x to ""
set o to o & u & (character id 2) & (name of t) & (character id 2) & x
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
  const open = () => every.filter((o) => !o.done && now() - from < whole && now() - o.from < (o.of ? more : last) && !(o.of && settled(o, every)));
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
  try {
    for (let ms = FIRST_MS; open().length; ms = AGAIN_MS) {
      await pause(ms); signal?.throwIfAborted?.();
      const due = open().filter((o) => !(o.next > now())), some = due.length ? due : open().slice(0, 1), got = String(await script(READ(at.window, some.map((o) => o.index)), { timeout: READ_MS }).catch(() => "")).split("\u0001");
      some.forEach((o, i) => {
        const [url, title, text] = (got[i] ?? "").split("\u0002");
        if (!url && got.length > 1) o.next = now() + HANGS_MS;
        if (!url || !text || (!(o instanceof PageOne) && !/\/\/(?:www\.)?google\.[\w.]+\/search/.test(url))) return; // a search that asks for a consent first says nothing yet
        o.title = title; o.read(text, { url }, now() - o.from); seen.add(url);
        if (o.still && isGone(title, text)) o.done = o.gone = true;
        if (o.done) o.over = now() - from;
        else o.next = now() + (o instanceof PageOne ? PAGE_AGAIN_MS : SEARCH_AGAIN_MS); // reading twelve tabs takes Safari 1.5 s: none is read again before it can have changed
      });
      const over = some.filter((o) => !o.led && o.text && (o.done || now() - o.from >= last || (!(o instanceof PageOne) && o.text.length > READY))); // the links of a search stand there before its text is at rest
      for (const o of over) o.led = true;
      if (over.length && now() - from < whole - 1500) await lead(over);
      if (soon && all.every(says) && open().length) { soon(); soon = null; }
    }
    if (papers.length) await Promise.race([Promise.all(papers), pause(Math.max(0, whole - (now() - from)))]);
  } finally {
    await parade?.end();
    log?.(`look_up: ${every.map((o) => `${o instanceof PageOne ? (o.at ?? o.url).replace(/^https?:\/\/(?:www\.)?/, "").slice(0, 60) : o.name} ${((o.from - from) / 1000).toFixed(1)}-${o.over ? (o.over / 1000).toFixed(1) : "never"}${missingOn(o, every).length ? ` without ${missingOn(o, every).join(", ")}` : ""}`).join("; ")}`);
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
