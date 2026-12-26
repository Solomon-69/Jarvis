// Which tab an address goes to. A second search on a site stays in the tab that shows the site, and an empty tab is used up; a new tab comes
// only when the person asks for one, for another site, or when the page holds something that would be lost: words written in it, or a
// document that is being worked on.
import { heardText } from "../rules/index.js";
import { related } from "./weblink.js";

const ASKED = /\b(?:new|another|separate|different|second|own|next) (?:browser )?tabs?\b|\bnouvel onglet\b|\bautre onglet\b|\b(?:nueva|otra) pesta[ñn]a\b/i;
const HERE = /\b(?:same|this|current) tab\b|\bm[êe]me onglet\b|\bmisma pesta[ñn]a\b/i;
/** Pages that are a piece of work of their own. */
const WORK = /^https?:\/\/(?:docs\.google\.com\/\w+\/(?:u\/\d+\/)?d\/|cad\.onshape\.com\/documents\/|(?:www\.)?figma\.com\/(?:file|design|board)\/|(?:www\.)?canva\.com\/design\/|github\.com\/[^/]+\/[^/]+\/(?:edit|new|issues\/new|compare)\b|mail\.google\.com\/.*compose|meet\.google\.com\/\w{3}-|[\w.-]*zoom\.us\/(?:j|wc)\/)/i;
const EMPTY = /^(?:|about:blank|favorites:.*|topsites:.*|chrome:\/\/(?:newtab|new-tab-page).*|edge:\/\/newtab.*)$/i;

const decoded = (u) => { try { return decodeURIComponent(u.replace(/\+/g, " ")); } catch { return u; } }, bare = (s) => String(s).toLowerCase().replace(/[\s\p{P}]+/gu, " ");

/** "same" or "new". `asked`: the tab the plan itself named ("same" when its words went on in the page they had just opened). */
export async function tabFor(x, app, url, { asked = null, words = heardText() } = {}) {
  if (ASKED.test(words)) return "new";
  if (typeof x?.page !== "function") return asked ?? "new";
  const page = await x.page(app).catch(() => null), at = String(page?.url ?? "");
  if (page && !page.none && EMPTY.test(at)) return "same";
  if (!/^https?:/.test(at)) return asked ?? "new";
  if (!related(at, url) && asked !== "same" && !HERE.test(words)) return "new";
  if (WORK.test(at)) return "new";
  const draft = await x.draft?.(app).catch(() => null);
  return draft && !bare(decoded(at)).includes(bare(draft)) ? "new" : "same"; // the words of a search are in its address: nobody's draft
}

/** What was really done for a call, so that taking it back does the opposite of that. */
export const went = new WeakMap();
