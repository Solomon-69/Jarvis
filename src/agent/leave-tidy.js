// How the screen is left when a task is done (Solomon, 28 Dec 2026: every result of a night was right in itself and counted as wrong, because pages it
// had only read were left open and one window lay over another). Jarvis knows what it opened itself (opened.js), so this needs no further answer from
// Claude: the pages it only read go, and two windows that were put beside each other are to be seen again. Nothing of the user's is touched.
// Off: agent.leaveTidy: false.
import { ASKED_SEARCH } from "./look-up/asked.js";
import { isBrowser } from "./weblink.js";
import { openedOf } from "./opened.js";
import { tidyOf } from "./tidy.js";

/** The person asked for pages themselves: then they stay, unless Claude says otherwise. */
const WANTS_PAGES = /\b(?:open|show|leave|keep|bring up|pull up|ouvre|montre|laisse|abre|muestra|deja)\b[^.;!?]{0,70}\b(?:tabs?|web ?pages?|(?:web)?sites?|links?|articles?|pages? (?:about|of|on|for|sur|de)|onglets?|pesta[ñn]as?)\b/i;
/** They asked for a search itself: then its results are what they want to see. */
const WANTS_SEARCH = /\b(?:search|google|duckduckgo|bing|ecosia|results?|such\w*|cherche\w*|recherche\w*|busca\w*)\b/i;
const ADDRESS = /\b[\w-]+\.(?:com|org|net|io|eu|fr|co\.uk|de|es|gov|edu)\b/i;

/** "close", "keep" or null (nobody can tell): what becomes of the pages this task opened. `pages`: what Claude said with its answer. */
export function pagesAfter({ pages, words = "", front = "" }) {
  if (ASKED_SEARCH.test(words) && pages !== "keep" && (isBrowser(front) || /^(?:|claude|jarvis|finder)$/i.test(front))) return null; // "Search the web for …": the page they asked for was closed, and an empty desktop was left (28 Dec 2026)
  if (pages === "keep" || pages === "close") return pages;
  if (WANTS_PAGES.test(words) || ADDRESS.test(words)) return "keep";
  return isBrowser(front) ? null : "close"; // the work ended in another app: the pages were its sources
}

export async function leaveTidy(run, { pages } = {}, { front, book = openedOf(run.rt), tidy = tidyOf(run.rt) } = {}) {
  if (run.rt?.cfg?.agent?.leaveTidy === false) return [];
  const from = run.stats?.started ?? 0, app = (await front?.().catch(() => null))?.name ?? "", what = pagesAfter({ pages, words: run.said.join(" "), front: app });
  // With a browser in front nobody can tell which page is the result. A page of search results behind it is not, unless they or Claude asked for it.
  const searches = what !== "close" && pages !== "keep" && !WANTS_SEARCH.test(run.said.join(" "));
  const closed = book.closeRead && (what === "close" || searches) ? await book.closeRead({ from, shown: isBrowser(app), ...(searches && { searches }) }) : [];
  await tidy?.again?.(from);
  return closed;
}
