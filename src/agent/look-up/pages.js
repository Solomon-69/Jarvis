// Pages read behind the one in front, many at once (native-tools/look-up.js): opened in one go, each read as soon as it stands, and closed again. Four places
// with their hours and prices took 32 pages one after another and 106 s (c1, 28 Dec 2026). Only in Safari, where Jarvis may already talk to it.
import { place, placesOn } from "./facts.js";

const FIRST_MS = 500, AGAIN_MS = 350, LAST_MS = 7000, FOLLOW_MS = 3800, STANDS_MS = 1500, LITTLE = 200, EACH_NAME = 2, MOST = 8, OWN_PAGE = 650;
const quoted = (s) => `"${String(s).replace(/["\\\r\n]/g, "")}"`, host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const plain = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Facts that have several values (an adult and a child, summer and winter), and that the place itself knows best. */
const OFFICIAL = /\b(?:hours|opening|times|open|price|prices|cost|costs|fee|fare|ticket|tickets|admission|phone|telephone|address)\b/i;

/** What was found, by the facts it answers. */
function told(o) {
  const by = new Map(), none = o.facts.filter((_, i) => !o.found[i]);
  o.found.forEach((f, i) => { if (f) by.set(f, [...(by.get(f) ?? []), o.facts[i]]); });
  return { lines: [...by].map(([f, of]) => `   ${of.join(", ")}: ${f}`), none };
}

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
  say(n) {
    const where = /\/\/(?:www\.)?google\./.test(this.at ?? "") || !this.at ? this.url : this.at, more = this.pages.filter((p) => p.text && p.found.some(Boolean)).map((p) => p.say(" "));
    if (!this.text && !more.length) return `${n}. ${this.name} (${where}): the page could not be read`;
    const { lines, none } = told(this), left = none.filter((f) => !this.pages.some((p) => p.found[p.facts.indexOf(f)]));
    return [`${n}. ${this.name} (${where})`, ...lines, ...more, ...(left.length ? [`   not on ${more.length ? "these pages" : "that page"}: ${left.join(", ")}`] : [])].join("\n");
  }
}

/** One page by its address: what it says of each fact. */
export class PageOne extends One {
  constructor(url, facts) { super(host(url), facts, url); }
  find(text) { return this.facts.map((f) => placesOn(text, f, OWN_PAGE)); }
  say(n) {
    const head = n === " " ? `   ${this.at ?? this.url}` : `${n}. ${this.at ?? this.url}${this.title ? ` “${this.title.slice(0, 70)}”` : ""}`;
    if (!this.text) return `${head}: the page could not be read`;
    const { lines, none } = told(this);
    return [head, ...lines, ...(none.length && n !== " " ? [`   not on that page: ${none.join(", ")}`] : [])].join("\n");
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
const READ = (window, at) => `set o to ""
tell application "Safari"
${at.map((i) => `try
set t to tab ${i} of window id ${window}
set u to URL of t
if u is missing value then set u to ""
set x to text of t
if x is missing value then set x to ""
set o to o & u & (character id 2) & (name of t) & (character id 2) & x
end try
set o to o & (character id 1)`).join("\n")}
end tell
return o`;
const SOURCES = (window, at) => `set o to ""
tell application "Safari"
${at.map((i) => `try
set o to o & (source of tab ${i} of window id ${window})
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
export async function closeAll({ window, own }, tabs, { script }) {
  await script(CLOSE(window, tabs), { timeout: 4000 }).catch(() => {});
  if (own) await script(CLOSE_OWN(window, tabs.map((t) => t.url)), { timeout: 2000 }).catch(() => {});
}

/** Pages by their address: all loading at once, each read as soon as it stands, and closed again unless they are to stay. */
export async function readPages(all, { script, now, pause, signal, keep, last = LAST_MS }) {
  const at = await openAll(all.map((o) => o.url), { script }), from = now();
  all.forEach((o, i) => { o.index = at.first + i; });
  try {
    for (let ms = FIRST_MS; all.some((o) => !o.done) && now() - from < last; ms = AGAIN_MS) {
      await pause(ms); signal?.throwIfAborted?.();
      const some = all.filter((o) => !o.done), got = String(await script(READ(at.window, some.map((o) => o.index)), { timeout: 4000 }).catch(() => "")).split("\u0001");
      some.forEach((o, i) => { const [url, title, text] = (got[i] ?? "").split("\u0002"); if (url && text) { o.title = title; o.read(text, { url }, now() - from); } });
    }
  } finally {
    if (!keep) await closeAll(at, all.map((o) => ({ index: o.index, url: o.at ?? o.url })), { script });
  }
}

const NEVER = /(?:^|\.)(?:google|gstatic|googleusercontent|youtube|facebook|instagram|tiktok|pinterest|reddit|x|twitter)\.\w/i, SELLERS = /tripadvisor|viator|getyourguide|klook|tiqets|headout|expedia|booking|musement|civitatis|groupon|wikipedia|guide|tours?\b|trip|travel|tickets?\b|pass\b/i;
/** The best pages of a search for this name, from the page's own source: the place itself before those who sell tickets to it. */
export function bestLinks(html, name) {
  const words = plain(name).split(" ").filter((w) => w.length > 3), seen = new Set(), found = [];
  for (const [, raw] of String(html).matchAll(/href="(https?:\/\/[^"]+)"/g)) {
    const url = raw.replace(/&amp;/g, "&").replace(/#.*$/, ""), h = host(url);
    if (!h || NEVER.test(h) || seen.has(url) || !/^[\x21-\x7e]+$/.test(url) || url.length > 300 || /\.(?:pdf|jpe?g|png|css|js)(?:$|\?)/i.test(url)) continue;
    seen.add(url);
    found.push({ url, h, score: words.filter((w) => plain(h).replace(/ /g, "").includes(w.slice(0, 6))).length * 2 - (SELLERS.test(h) ? 4 : 0) - found.length * 0.5 });
    if (found.length > 9) break;
  }
  return found.sort((a, b) => b.score - a.score).slice(0, EACH_NAME).map((f) => f.url);
}

/** The second look: the places' own pages, for hours, prices and what the search did not say. */
export async function follow(all, mine, deps) {
  if (!mine) return;
  const some = all.filter((o) => o.index && o.text && (o.found.some((f) => !f) || o.facts.some((f) => OFFICIAL.test(f))));
  if (!some.length) return;
  const sources = String(await deps.script(SOURCES(mine.window, some.map((o) => o.index)), { timeout: 4000 }).catch(() => "")).split("\u0001");
  some.forEach((o, i) => { const facts = o.facts.filter((f, k) => OFFICIAL.test(f) || !o.found[k]); o.pages = bestLinks(sources[i] ?? "", o.name).map((u) => new PageOne(u, facts)); });
  const each = some.length > MOST / EACH_NAME ? 1 : EACH_NAME;
  for (const o of some) o.pages = o.pages.slice(0, each);
  const pages = some.flatMap((o) => o.pages);
  if (pages.length) await readPages(pages, { ...deps, last: FOLLOW_MS }).catch((e) => { if (deps.signal?.aborted) throw e; });
}
