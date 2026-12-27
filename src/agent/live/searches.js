// The searches a sentence asks for, read by rule while it is still being spoken: "find today's euro to yen rate, the price of the bullet train
// from Tokyo to Kyoto, and the opening hours of teamLab Planets, Himeji Castle and Fushimi Inari" is five. Nothing is guessed: "I find it
// nice", a question, words to be written down, and things on this Mac or on the page are none.
import { siteNamed } from "./sites.js";
import { bare, wordsOf } from "./certain.js";
import { ask, righted } from "./corrections.js";
import { askedAt } from "./asked.js";

const MOST_WORDS = 14, MOST = 8;
const JOIN = new Set(["and", "then", "also", "plus"]);
const POLITE = new Set("please just now can could would you me also then hey jarvis ok okay so um uh well alright i want to need like let's first next want in with on using and the browser your help".split(" "));
// Verbs that begin another thing to do: the list of searches is over there.
const OTHER = new Set(("open close quit make create write draft add put move rename sort copy set turn switch play watch pause stop start launch read list count compare summarise summarize translate book remind tell show give download scroll click press tap type go keep leave "
  + "take work calculate delete remove trash save send email text message reply buy order pay post publish visit select choose pick zoom reload use do let paste print export share note mark highlight bring call").split(" "));
const VERBS = [["look", "up"], ["look", "for"], ["search", "the", "web", "for"], ["search", "google", "for"], ["search", "online", "for"], ["search", "for"], ["google"], ["find", "me"], ["find"], ["get", "me"], ["check"]];
const THING = "(?:ticket |train |entrance |entry |admission |current |average )*(?:prices?|costs?|fares?|fees?|tickets?)|(?:opening|closing|visiting) (?:hours?|times?|days?)|(?:exchange |interest )?rates?|weather(?: forecast)?|forecast|address(?:es)?|phone numbers?|distance|population|height|length|size|age|capital|travel time|timetable|schedule|release date|reviews?|ratings?|recipe";
/** "Check" and "get me" are said of boxes and coffee too: only with one of the things above. */
const NEEDS_THING = new Set(["check", "get"]);
/** "Find the invoice" is on this Mac: a plain "find …" is for the web when a browser was named, or its words are of the kind that is looked up there. */
const WEBBY = /\b(?:best|cheap(?:est)?|cheaper|nearest|today's|tonight's|tomorrow's|this week's|latest|current|upcoming|news|flights?|hotels?|hostels?|restaurants?|caf[ée]s?|trains?|buses|concerts?|events in|things to do|results? of|winner|score|exchange|yen|euros?|dollars?|review|recipe|how to|official|website|near|open on)\b/i;
const DET = "(?:(?:the|a|an|today's|tomorrow's|this week's|current|latest|exact|normal)\\s+)*";
/** "the opening hours and ticket prices of": what is asked about each of the names after it. */
const ABOUT = new RegExp(`^${DET}((?:${THING})(?:(?:\\s*,\\s*|\\s+)(?:and\\s+)?(?:the\\s+)?(?:${THING}))*)\\s+(?:of|for|at|in)\\s+(.+)$`, "i");
const ASKS_ABOUT = new RegExp(`^${DET}(?:${THING})(?:(?:\\s*,\\s*|\\s+)(?:and\\s+)?(?:the\\s+)?(?:${THING}))*(?:\\s+(?:of|for|at|in))?$`, "i"), BEGINS_ABOUT = new RegExp(`^${DET}(?:${THING})\\b`, "i");
// Nothing for the web: on this Mac, on the page, a person's own, or words that stand for something said before.
const NOT_WEB = /\b(?:my|mine|our|your|it|its|them|him|her|these|those|myself|file|files|folders?|notes?|e-?mails?|messages?|screenshots?|attachments?|bookmarks?|tabs?|windows?|desktop|downloads|button|menu|settings?|cursor|pointer|word|sentence|paragraph|page|way|out|gap|slot|calendar|reminders?|contacts?|selection|selected|clipboard|trash|here|there|something|anything|everything|someone|somebody|myself|the (?:first|second|third|last|next|top|other|same|right|left|one)\b.{0,12})\b|^(?:this|that|one|ones|more|both|all|each|a|the)$|^(?:this|that|no|not|actually|instead|wait|sorry|rather|with|without|for|by|as|but)\b|\b\p{Lu}[\p{L}]+'s (?:number|address|birthday|e-?mail)\b/iu;
// A sentence with a verb of its own is told, not looked for: "the price of milk is too high".
const TELLS = /\b(?:i|i'm|i'll|we|we're|he|she|they|you|is|are|was|were|has|have|had|will|would|should|could|can|may|might|goes|went|seems?|looks?|don't|doesn't|isn't|because|if|when|while|so)\b/i;
const QUESTION = /^(?:what|what's|where|where's|when|why|who|who's|which|how|did|do|does|is|are|was|were|has|have|am)$/;
// What follows is written down as it is said, whatever it asks for.
const DICTATES = /\b(?:note|saying|says|write|writes|type|remind|reminders?|message|e-?mail|mail|text (?!edit)\w+|tweet|reply|tell (?!me)|called|titled|named|dictate|subject)\b/i;
const BROWSERS = { safari: "Safari", chrome: "Google Chrome", "google chrome": "Google Chrome", firefox: "Firefox", edge: "Microsoft Edge", brave: "Brave Browser", arc: "Arc", opera: "Opera", vivaldi: "Vivaldi" };
const NAMED = /\b(?:in|on|with|using|open|to)\s+(google chrome|safari|chrome|firefox|edge|brave|arc|opera|vivaldi)\b/gi;
// Another place to look in: whoever knows that place does it (sites.js, or the agent).
const ELSEWHERE = /\b(?:in|on|open|go to|switch to)\s+(?:the\s+|my\s+)?(?:notes|mail|finder|calendar|maps|google maps|apple maps|reminders|messages|photos|music|spotify|numbers|pages|keynote|contacts|app store|youtube|amazon|ebay|reddit|wikipedia|github|pinterest|tiktok|instagram|vinted|leboncoin|gutenberg|imdb|netflix)\b/i;
// Names that hold an "and".
const ONE_NAME = /\b(?:victoria and albert|marks and spencer|fortnum and mason|dolce and gabbana|barnes and noble|ben and jerry|procter and gamble|johnson and johnson|bang and olufsen|crate and barrel|trinidad and tobago|bosnia and herzegovina|antigua and barbuda|romeo and juliet|tom and jerry|fish and chips|bed and breakfast|black and white|pride and prejudice|war and peace|tyne and wear|saint kitts and nevis|simon and garfunkel|smith and wesson|abercrombie and fitch|arts and crafts|rock and roll|science and industry|food and drink)\b/i;
const HEAD = /\b(?:museum|castle|park|gardens?|hotel|temple|shrine|tower|palace|gallery|zoo|station|airport|restaurant|cathedral|church|theatre|theater|market|bridge|beach|island|stadium|library|aquarium|planets)$/i;

export const ends = (w) => /[,.;:!?…]["”’)]*$/.test(w), stops = (w) => /[.!?;:…]["”’)]*$/.test(w);
const tidy = (list) => list.join(" ").replace(/^[\s,.;:!?…"“”]+|[\s,;:.!?…"“”]+$/g, "").replace(/[,.;:!?…](?=\s)/g, "").replace(/\s+(?:in|on|with|using) (?:google chrome|safari|chrome|firefox|edge|brave|arc|opera|vivaldi|google|the (?:web|internet)|the browser)$/i, "").trim();
const name = (t) => /^(?:\p{Lu}|\d)/u.test(t);

/** How many words a verb of search has at place i, or 0. */
function verbAt(plain, i) { return VERBS.find((v) => v.every((w, k) => plain[i + k] === w))?.length ?? 0; }

/** "When I clap, open Notes": not now. */
export const later = (clause) => /^\W*(?:(?:and|then|but|so)\s+)*(?:when|whenever|if|once|as soon as|after|before|unless|until|every|each time|tomorrow|tonight|later|at \d|in (?:\d+|an?|five|ten) (?:min|hour|sec|moment))/i.test(clause);

/** "And for my sister look up …": whom it is for, said first and without a comma. */
const FOR = /^(?:(?:and|also|so|then|now)\s+)*for\s+(?:(?:my|our|the|a|his|her|their)\s+)?\S+(?:\s+\S+)?(?:\s+(?:please|can you|could you))?$/;
function forWhom(all, plain, i) {
  let from = i;
  while (from > 0 && !stops(all[from - 1])) from--;
  return FOR.test(plain.slice(from, i).join(" "));
}

/** Is word i where a request can begin, with only words of politeness since the last stop? */
export function begins(all, plain, i) {
  for (let k = i - 1; k >= 0; k--) {
    if (ends(all[k])) return !(k === i - 1 && /^(?:i|we|you|they)$/.test(plain[k]));
    if (k in BROWSERS || Object.hasOwn(BROWSERS, plain[k])) continue;
    if (JOIN.has(plain[k]) && k === i - 1) return !QUESTION.test(plain[0]); // "… and find"
    if (!POLITE.has(plain[k])) return forWhom(all, plain, i);
    if (k === i - 1 && (plain[k] === "i" || (plain[k] === "you" && !/^(?:can|could|would|will)$/.test(plain[k - 1] ?? "")))) return false; // "I find it nice"
  }
  return true;
}

/** The pieces after a verb of search, up to the next thing to do: [{ from, to, closed, after }] in places of words. */
function pieces(all, plain, start) {
  const out = [];
  let from = start, open = true;
  const push = (to, closed, after) => { if (to > from) out.push({ from, to, closed, after }); };
  for (let i = start; i < all.length; i++) {
    const fresh = i === from, verb = verbAt(plain, i);
    if (fresh && (OTHER.has(plain[i]) || verb || QUESTION.test(plain[i]) || TELLS.test(all.slice(i, i + 2).map(bare).join(" ").replace(/ .*$/, "")))) { open = false; break; }
    if (JOIN.has(plain[i]) && i > start) {
      const said = tidy(all.slice(from, i));
      if (!ends(all[i - 1]) && i > from && plain[i] === "and" && ASKS_ABOUT.test(said)) continue; // "the opening hours and ticket prices of"
      if (i > from) push(i, true, "and");
      from = i + 1;
      continue;
    }
    if (ends(all[i])) {
      const said = tidy(all.slice(from, i + 1));
      if (i + 1 < all.length && ASKS_ABOUT.test(said) && BEGINS_ABOUT.test(plain.slice(i + 1, i + 6).join(" ").replace(/^and /, "")) && /\b(?:of|for|at)\b/.test(plain.slice(i + 1, i + 8).join(" "))) continue; // "the price, the opening hours of"
      push(i + 1, i + 1 < all.length, stops(all[i]) ? "stop" : "comma");
      from = i + 1;
      continue;
    }
    // "rate the price of": the comma was not heard, and yet a new thing begins.
    if (i > from + 1 && /^(?:the|today's|current)$/.test(plain[i]) && !/^(?:of|for|at|in|from|to|on|with|by|near|and|or|than|about|like|between|via|the)$/.test(plain[i - 1]) && (i + 1 >= all.length || BEGINS_ABOUT.test(plain.slice(i, i + 5).join(" ")))) { push(i, i + 1 < all.length, "gap"); from = i; }
  }
  if (open && from < all.length) push(all.length, false, null);
  return { list: out, over: !open };
}

/** Two halves of one name: "Victoria" and "Albert Museum". */
const oneName = (a, b) => ONE_NAME.test(`${a} and ${b}`) || (!/\s/.test(a) && !HEAD.test(a) && HEAD.test(b) && b.split(" ").length === 2);

/** What `text` wants looked up on the web, corrections taken in: { app: the browser that was named, items, held, turns }. */
export const searchesIn = (text, at) => righted(text, (t) => plainSearches(t, at));

/** The same of words that do not turn round: { app, items: [{ q, it, about, from, to, closed }] }, each `closed` once something else has begun. */
function plainSearches(text, { site = null, app = null } = {}) {
  const all = wordsOf(text), plain = all.map(bare), items = [];
  // On another site or in an app a search is for that place; "look up how many …" is a question for the web wherever one is.
  const elsewhere = (site && site !== "google" && site !== "web") || app;
  if (all.length < 2) return { app: null, items };
  let browser = null;
  for (let i = 0; i < all.length && items.length < MOST; i++) {
    const long = verbAt(plain, i);
    if (!long || !begins(all, plain, i)) continue;
    const before = all.slice(0, i).join(" "), clause = before.split(/[.!?]\s+/).at(-1);
    if (DICTATES.test(before.replace(/\btext ?edit\b/gi, " ")) || ELSEWHERE.test(clause) || later(clause) || (QUESTION.test(plain[0]) && !/[.!]\s/.test(before))) break;
    const out = plain[i] === "find" && plain[i + long] === "out" ? 1 : 0, loosely = out > 0 || !["look", "search", "google"].includes(plain[i]);
    const question = askedAt(all, plain, i + long + out, { web: !loosely, next: (k) => OTHER.has(plain[k]) || verbAt(plain, k) > 0 });
    if (question) {
      const { it, words, from, to, closed, good } = question;
      if (good && !(elsewhere && plain[i] === "search")) items.push({ q: it, it, about: null, from, to, closed, words });
      i = Math.max(i, to - 1);
      continue;
    }
    if (elsewhere) break;
    const { list, over } = pieces(all, plain, i + long), commas = list.some((x) => x.after === "comma"), strict = NEEDS_THING.has(plain[i]), loose = /^(?:find|look for)$/.test(plain.slice(i, i + long).join(" ").replace(/ me$/, ""));
    browser = [...before.matchAll(NAMED)].at(-1)?.[1] ?? browser;
    let about = null, was = null, seen = 0;
    for (let k = 0; k < list.length; k++) {
      let p = list[k], said = tidy(all.slice(p.from, p.to));
      const next = list[k + 1], joined = p.after === "and" && next ? tidy(all.slice(next.from, next.to)) : null;
      const m = ABOUT.exec(said), thing = (m ? m[2] : said).replace(/^the\s+/i, "");
      if (joined !== null && !commas && (oneName(thing, joined) || ONE_NAME.test(`${thing} and ${joined}`))) { p = { ...p, to: next.to, closed: next.closed, after: next.after }; said = tidy(all.slice(p.from, p.to)); k++; }
      else if (p.after === "and" && !commas && !/\s/.test(thing) && !next?.closed && !over) p = { ...p, closed: false }; // "Victoria and …" may be one name
      const one = ABOUT.exec(said);
      if (one) about = one[1].replace(/\s+/g, " ").trim();
      const it = one ? one[2] : said, listed = !one && about && was;
      // After a full stop only a name goes on with the list; other words are a new sentence.
      if (listed && was.after === "stop" && !(name(it) && (it.split(" ").length > 1 || p.after === "and"))) break;
      const asks = `${it}${about && (one || listed) ? ` ${about}` : ""}`, end = all.slice(p.to, p.to + 2).map(bare).join(" ");
      const named = /\b(?:on|in|at)\s+(?:the\s+)?([\p{L} ]{4,20})$/iu.exec(it), elsewhere = named && siteNamed(named[1]) && !/^google$/i.test(named[1]);
      const hangs = /\b(?:of|for|at|in|from|to|on|with|by|near|and|or|the|a|an|between|about)$/i.test(it);
      const good = it && !hangs && (one || listed || (!strict && (!loose || browser || seen || WEBBY.test(it)))) && !NOT_WEB.test(it) && !(TELLS.test(it) && !/^the who\b/i.test(it)) && !elsewhere && asks.split(" ").length <= MOST_WORDS && (one || listed || it.split(" ").length > 1) && !/^(?:is|are|was|were|has|have|will)\b/.test(end) && !ASKS_ABOUT.test(it);
      if (!good) { if (seen && !listed) break; was = p; if (!seen && !one) break; continue; }
      seen++;
      items.push({ q: ask(it, one || listed ? about : null), it, about: one || listed ? about : null, from: p.from, to: p.to, closed: p.closed || (k === list.length - 1 && over), words: said });
      if (/\bin (?:google chrome|safari|chrome|firefox|edge|brave|arc|opera|vivaldi)\W*$/i.test(all.slice(p.from, p.to).join(" "))) browser = all.slice(p.from, p.to).join(" ").match(/(google chrome|\p{L}+)\W*$/iu)[1];
      was = p;
    }
    i = Math.max(i + long - 1, (list.at(-1)?.to ?? i + long) - 1);
  }
  return { app: browser ? BROWSERS[browser.toLowerCase()] : null, items: items.slice(0, MOST) };
}
