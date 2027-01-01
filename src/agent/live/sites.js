// Where the web parts of a sentence go: "go to YouTube", "search for piano music" (there, not on Google), "play the first one".
import { isWork } from "../instant-doubt.js";
/** A way, or words that point back ("from there"), is no place: "how to get from there to the SS Great Britain" opened Great Britain Rock in Australia (28 Dec 2026). */
const A_WAY = /\b(?:how|way|ways|route|routes|directions?|get|getting|from|between|there|here|by (?:car|bus|train|bike|foot|public))\b/i;
/** Words that name nothing yet: "show me" alone, half of a sentence, opened Maine. */
const NO_NAME = /^(?:me|us|it|that|this|them|the|a|an|my|our|where|what|which|when)$/i;

const q = encodeURIComponent;
/** name -> [address, the address of a search there]. */
const SITES = {
  youtube: ["https://www.youtube.com/", (s) => `https://www.youtube.com/results?search_query=${q(s)}`],
  "youtube music": ["https://music.youtube.com/", (s) => `https://music.youtube.com/search?q=${q(s)}`],
  google: ["https://www.google.com/", (s) => `https://www.google.com/search?q=${q(s)}`],
  "google images": ["https://images.google.com/", (s) => `https://www.google.com/search?udm=2&q=${q(s)}`],
  "google maps": ["https://www.google.com/maps", (s) => `https://www.google.com/maps/search/${q(s)}`],
  wikipedia: ["https://en.wikipedia.org/wiki/Main_Page", (s) => `https://en.wikipedia.org/wiki/Special:Search?search=${q(s)}`],
  github: ["https://github.com/", (s) => `https://github.com/search?q=${q(s)}&type=repositories`],
  reddit: ["https://www.reddit.com/", (s) => `https://www.reddit.com/search/?q=${q(s)}`],
  amazon: ["https://www.amazon.com/", (s) => `https://www.amazon.com/s?k=${q(s)}`],
  ebay: ["https://www.ebay.com/", (s) => `https://www.ebay.com/sch/i.html?_nkw=${q(s)}`],
  "hacker news": ["https://news.ycombinator.com/", (s) => `https://hn.algolia.com/?q=${q(s)}`],
  "bbc news": ["https://www.bbc.com/news", (s) => `https://www.bbc.co.uk/search?q=${q(s)}`],
  bbc: ["https://www.bbc.com/", (s) => `https://www.bbc.co.uk/search?q=${q(s)}`],
  imdb: ["https://www.imdb.com/", (s) => `https://www.imdb.com/find/?q=${q(s)}`],
  "stack overflow": ["https://stackoverflow.com/", (s) => `https://stackoverflow.com/search?q=${q(s)}`],
  "project gutenberg": ["https://www.gutenberg.org/", (s) => `https://www.gutenberg.org/ebooks/search/?query=${q(s)}`],
  "internet archive": ["https://archive.org/", (s) => `https://archive.org/search?query=${q(s)}`],
  pinterest: ["https://www.pinterest.com/", (s) => `https://www.pinterest.com/search/pins/?q=${q(s)}`],
  tiktok: ["https://www.tiktok.com/", (s) => `https://www.tiktok.com/search?q=${q(s)}`],
  instagram: ["https://www.instagram.com/"], facebook: ["https://www.facebook.com/"], linkedin: ["https://www.linkedin.com/"], twitter: ["https://x.com/"], x: ["https://x.com/"],
  gmail: ["https://mail.google.com/"], "google docs": ["https://docs.google.com/"], "google drive": ["https://drive.google.com/"], netflix: ["https://www.netflix.com/"], vinted: ["https://www.vinted.fr/"],
  "duck duck go": ["https://duckduckgo.com/", (s) => `https://duckduckgo.com/?q=${q(s)}`], duckduckgo: ["https://duckduckgo.com/", (s) => `https://duckduckgo.com/?q=${q(s)}`],
  excalidraw: ["https://excalidraw.com/"], "human benchmark": ["https://humanbenchmark.com/"], "song maker": ["https://musiclab.chromeexperiments.com/Song-Maker/"], "chrome music lab": ["https://musiclab.chromeexperiments.com/"],
  "google sheets": ["https://docs.google.com/spreadsheets/"], "google slides": ["https://docs.google.com/presentation/"], "google calendar": ["https://calendar.google.com/"], "google translate": ["https://translate.google.com/"], desmos: ["https://www.desmos.com/calculator"], "wolfram alpha": ["https://www.wolframalpha.com/"],
  "apple's website": ["https://www.apple.com/"], "the apple website": ["https://www.apple.com/"], openstreetmap: ["https://www.openstreetmap.org/", (s) => `https://www.openstreetmap.org/search?query=${q(s)}`],
};
const NTH = { first: 1, "1st": 1, top: 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5, last: -1 };
const key = (s) => String(s).toLowerCase().replace(/[.!?,]+$/g, "").replace(/^(?:the|my)\s+(?!apple website)/, "").replace(/\s+(?:website|site|web ?page|homepage|home page|\.com)$/, "").replace(/\.com$/, "").trim();
const far = (a, b) => { let row = [...b].map((_, i) => i + 1); [...a].forEach((x, i) => { let left = i + 1, up = i; row = [...b].map((y, j) => { const v = Math.min(left + 1, row[j] + 1, up + (x === y ? 0 : 1)); up = row[j]; left = v; return v; }); }); return row.at(-1); };
/** The site of these words, also as it sounds: "Jithub.com" is GitHub. */
export const siteNamed = (s) => {
  const k = key(s), one = k.replace(/ /g, "");
  if (Object.hasOwn(SITES, k)) return k;
  return one.length < 6 ? null : Object.keys(SITES).find((n) => n.length > 5 && Math.abs(n.length - one.length) < 2 && far(n.replace(/ /g, ""), one) <= (n.length > 8 ? 2 : 1)) ?? (/^[jg][ie]t ?h[ua]b$/.test(k) ? "github" : null);
};
/** The address of a site by its name: "Hacker News" -> "https://news.ycombinator.com/". */
export const siteAddress = (name) => { const n = siteNamed(name); return n ? SITES[n][0] : null; };
/** "Google Maps at the Royal Mile" -> that place on the map; null for a place only the person knows ("at my house", "there"). */
export const mapsAt = (words) => {
  const m = /^google maps\s+(?:at|on|for|showing|to show)\s+(.{3,60})$/i.exec(String(words).trim());
  return m && !/\b(?:my|our|your|his|her|their|it|that|this|there|here|same|home|work)\b/i.test(m[1]) ? SITES["google maps"][1](m[1].replace(/^the\s+/i, "")) : null;
};
export const isKnownAddress = (url) => Object.values(SITES).some(([u]) => u === url);
/** A place on Google Maps: `mapsAt` made it. */
export const isMapsPlace = (url) => String(url).startsWith(SITES["google maps"][1](""));
const call = (name, args) => ({ name, args });

/** What a part of a sentence asks of the web, with `at`: { site, browser } where the sentence has got to. { calls, at, ends } or null. */
export function webPart(text, at = {}) {
  const t = String(text).trim().replace(/[.!?]+$/, "").replace(/^(?:(?:please|now|just|can you|could you|then|and|also)\s+)+/i, "").replace(/\s+(?:please|for me)$/i, "");
  let m;
  if ((m = /^(?:open|go (?:on)?to|go on|visit|load|bring up|show me|pull up|take me to|head to)\s+(.+?)(?:\s+(?:in|on|with)\s+(?:safari|the browser|a new tab))?$/i.exec(t))) {
    const site = siteNamed(m[1]);
    if (site) return { calls: [call("web_go", { url: SITES[site][0], tab: at.site && !at.old ? "same" : "new" })], at: { site, list: SITES[site][0] }, ends: false };
  }
  if ((m = /^(?:search|look up|look for|find(?! out\b)|google)(?: (?:on |in )?(youtube|google|wikipedia|github|amazon|reddit))?(?: for)?\s+(?:for\s+)?(.+?)(?:\s+(?:on|in)\s+([\p{L} ]+?))?$/iu.exec(t))) {
    const named = m[3] ? siteNamed(m[3]) : null, site = named ?? (m[1] ? siteNamed(m[1]) : /^google\b/i.test(t) ? "google" : /^(?:search|look up)/i.test(t) || at.site ? at.site : null);
    const what = m[3] && !named ? `${m[2]} ${/\s(on|in)\s/i.exec(t.slice(t.toLowerCase().lastIndexOf(m[2].toLowerCase())))?.[1] ?? "in"} ${m[3]}` : m[2];
    if (site && SITES[site]?.[1] && !/^(?:it|that|this|them)$/i.test(what) && !isWork(what, t)) return { calls: [call("web_go", { url: SITES[site][1](what.replace(/^["“]|["”]$/g, "")), tab: at.site ? "same" : "new" })], at: { site, list: SITES[site][1](what.replace(/^["“]|["”]$/g, "")) }, ends: true };
  }
  if ((m = /^(?:open|play|click(?: on)?|press|watch|choose|select|pick|start|show me|go to|read)\s+(?:the\s+)?(first|1st|top|second|2nd|third|3rd|fourth|4th|fifth|5th|last)(?:\s+(?:one|result|video|link|article|song|item|repo(?:sitory)?|post|story|hit|clip|page|book))?$/i.exec(t)) && at.site)
    return { calls: [call("pick_result", { n: NTH[m[1].toLowerCase()], ...(at.list && { from: at.list }) })], at: { site: at.site }, ends: false };
  if ((m = /^(?:click(?: on)?|press|go to|open|show me|select|choose)\s+(?:the\s+)?(.{3,40}?)(?:\s+(?:page|tab|section|button|link|menu))$/i.exec(t)) && at.site && !NTH[m[1].toLowerCase()])
    return { calls: [call("first_rule", { act: `click ${m[1]}`, place: at.site, site: true })], at: { site: at.site }, ends: false };
  if ((m = /^(?:click(?: on)?|press|tap)\s+(?:the\s+|on\s+)?((?!it$|that$|this$|there$).{2,40})$/i.exec(t)) && at.site && !NTH[m[1].split(" ")[0].toLowerCase()])
    return { calls: [call("first_rule", { act: `click ${m[1]}`, place: at.site, site: true })], at: { site: at.site }, ends: true };
  if ((m = /^(?:open|go to|show(?: me)?)\s+(?:the\s+|my\s+)?(downloads|documents|desktop|pictures|movies|music|applications)\s+folder$/i.exec(t))) return { calls: [call("show_place", { folder: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() })], at: { app: "Finder", site: null }, ends: false };
  if (at.app === "Maps" && (m = /^(?:search(?: for)?|find|look for|look up|show(?: me)?|go to|zoom (?:in )?(?:on|to))\s+(?:me\s+)?(.+)$/i.exec(t)) && !siteNamed(m[1]) && !A_WAY.test(m[1]) && !NO_NAME.test(m[1].trim())) return { calls: [call("show_place", { map: m[1] })], at: { app: "Maps", site: null }, ends: true };
  if (at.app === "Notes" && /^(?:make|create|start|open|add) (?:a |an? )?(?:new |empty |blank )?note$/i.test(t) || /^open (?:a )?new window$/i.test(t)) return { calls: [call("in_front", { action: "new_window" })], at: {}, ends: false };
  // A question ("what's the weather in Porto on Sunday?") is answered, not left with a page of results (1 Jan 2027).
  if ((m = /^(?:show me|look up) the weather(?: (?:in|for) (.+))?$/i.exec(t))) return { calls: [call("web_go", { url: SITES.google[1](`weather ${m[1] ?? ""}`.trim()), tab: at.site ? "same" : "new" })], at: { site: "google" }, ends: true };
  if (/^(?:go|take me) back(?: a page)?$/i.test(t) && at.site) return { calls: [call("in_front", { action: "back" })], at: { site: at.site }, ends: true };
  return null;
}

const SAID = { youtube: "YouTube", github: "GitHub", imdb: "IMDb", ebay: "eBay", tiktok: "TikTok", bbc: "the BBC", "bbc news": "the BBC" };
const GOES_ON = /\s(?:and|then)\s+(?:play|open|click|tell|show|find|read|choose|pick|compare|summari[sz]e|download|give|make|write|save|connect|install|let|type|buy|order|send|e-?mail|text|message|share|add|put|copy|post|tweet|print|remind|call|translate)\b/i;
const FORMS = [
  [/^(?:search|look)(?: (?:on|in|through|up))? (.+?) for (.+)$/i, 1, 2],
  [/^(?:open|go to|go on) (.+?)(?:,)? (?:and|then|and then) (?:search|look)(?: for| up)? (.+)$/i, 1, 2],
  [/^(?:search(?: for)?|look up|look for|find)(?: me)? (.+) (?:on|in) (.+?)$/i, 2, 1],
];
/** A whole request that is one search on a site it names: "search YouTube for red bicycles". { url, text } or null. */
export function siteSearch(words) {
  const t = String(words).trim().replace(/[.!?]+$/, "").replace(/^(?:(?:please|now|just|can you|could you|then|and|also)\s+)+/i, "");
  if (GOES_ON.test(t.replace(/^(?:open|go to|go on) .+? (?:and|then|and then) /i, ""))) return null;
  for (const [form, where, what] of FORMS) {
    const m = form.exec(t), site = m && siteNamed(m[where]), wanted = m?.[what].replace(/^["“]|["”]$/g, "").trim();
    if (site && SITES[site][1] && !/^(?:it|that|this|them|something|stuff)$/i.test(wanted) && !isWork(wanted, t)) return { url: SITES[site][1](wanted), text: `Here is the search on ${SAID[site] ?? site.replace(/\b\p{L}/gu, (c) => c.toUpperCase())}.` };
  }
  return null;
}
