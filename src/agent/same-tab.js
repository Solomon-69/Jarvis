// Which tab an address goes to. Nothing that somebody may still want is written over: a page of the user's stays, and so does one that Jarvis
// opened because it was asked for ("the page about otters and the one about tides" came into one tab, on top of the user's own, 27 Dec 2026).
// Only an empty tab is used up, and in a tab of Jarvis's own what one merely passes through (a list of results, a front page) or what would go
// on playing behind. The user's words come first: "in this tab", "in a new tab".
import { heardText } from "../rules/index.js";
import { oneTab } from "./one-tab.js";
import { related } from "./weblink.js";

const ASKED = /\b(?:new|another|separate|different|second|own|next) (?:browser )?tabs?\b|\bnouvel onglet\b|\bautre onglet\b|\b(?:nueva|otra) pesta[ñn]a\b/i;
const HERE = /\b(?:same|this|current) tab\b|\bm[êe]me onglet\b|\bmisma pesta[ñn]a\b/i;
/** Pages that are a piece of work of their own. */
const WORK = /^https?:\/\/(?:docs\.google\.com\/\w+\/(?:u\/\d+\/)?d\/|cad\.onshape\.com\/documents\/|(?:www\.)?figma\.com\/(?:file|design|board)\/|(?:www\.)?canva\.com\/design\/|github\.com\/[^/]+\/[^/]+\/(?:edit|new|issues\/new|compare)\b|mail\.google\.com\/.*compose|meet\.google\.com\/\w{3}-|[\w.-]*zoom\.us\/(?:j|wc)\/)/i;
const EMPTY = /^(?:|about:blank|favorites:.*|topsites:.*|chrome:\/\/(?:newtab|new-tab-page).*|edge:\/\/newtab.*)$/i;

/** A page one only passes through: the front page of a site, or a list of results. */
const FRONT = /^\/(?:(?:wiki\/)?Main_Page|home|index\.\w+|[a-z]{2}(?:-[a-z]{2})?)?\/?$/i, LIST = /\/(?:search|results?|find|sch)\b|\/wiki\/Special:Search/i, ASKS = ["q", "query", "search", "search_query", "k", "_nkw", "searchTerm"];
/** Two of these at once would play into each other. */
const PLAYS = /(?:^|\.)(?:youtube|vimeo|dailymotion|twitch|netflix|spotify|soundcloud|deezer|bandcamp|tiktok)\.\w+$/i;
/** One round of GeoGuessr after the other, each with its globe: 29 of them filled the memory of the Mac (29 Dec 2026). A match against others is never left. */
const GLOBE = /^(?:www\.)?geoguessr\.com\/(?:maps|game)\//i;
export const passing = (u) => { try { const { pathname, searchParams, host } = new URL(u); return GLOBE.test(host + pathname) || FRONT.test(pathname) || LIST.test(pathname) || ASKS.some((k) => searchParams.has(k)) || PLAYS.test(host); } catch { return false; } };

/** A map that was opened is what was asked for, not a list one passes through: the next search wrote over Rossio Square (speak-more, 27 Dec 2026). The way there goes on in it. */
const path = (u) => { try { return new URL(u).pathname; } catch { return ""; } };
const leavesMap = (at, url) => /^\/maps\/(?:place|search|@)/.test(path(at)) && !/^\/maps\/dir\b/.test(path(url));

const decoded = (u) => { try { return decodeURIComponent(u.replace(/\+/g, " ")); } catch { return u; } }, bare = (s) => String(s).toLowerCase().replace(/[\s\p{P}]+/gu, " ");

/** "same" or "new". `asked`: the tab the plan itself named ("same" when its words went on in the page they had just opened). */
export async function tabFor(x, app, url, { asked = null, words = heardText() } = {}) {
  if (ASKED.test(words)) return "new";
  if (typeof x?.page !== "function") return asked ?? "new";
  const mine = await oneTab(x, app, url, words).catch(() => false); // a tab of its own for this site, from an earlier request
  const page = await x.page(app).catch(() => null), at = String(page?.url ?? "");
  if (page && !page.none && EMPTY.test(at)) return "same";
  if (!/^https?:/.test(at)) return asked ?? "new";
  const here = asked === "same" || HERE.test(words);
  if (!here && !mine && (!related(at, url) || !passing(at) || leavesMap(at, url))) return "new";
  if (WORK.test(at)) return "new";
  if (!here && !mine && !(await x.opened?.ownInFront?.(app).catch(() => false))) return "new"; // the user's, or nobody knows whose
  const draft = await x.draft?.(app).catch(() => null);
  return draft && !bare(decoded(at)).includes(bare(draft)) ? "new" : "same"; // the words of a search are in its address: nobody's draft
}

/** What was really done for a call, so that taking it back does the opposite of that. */
export const went = new WeakMap();
