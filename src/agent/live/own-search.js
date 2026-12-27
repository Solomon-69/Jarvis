// A search on the page they are on, done as a person does it: into the site's own search bar, in the same tab. The address of a search is
// only for a page without one (order of 26 Dec 2026, part 9).
import { readLine } from "../../fast/slim.js";

const FIELD = /^(?:text field|search field|search text field|combo box|text area|text entry area)$/;
const SAYS = /\b(?:search|find|look for|rechercher?|recherchez|rech\.|buscar|busca|suchen?|cerca|zoek(?:en)?|sök|szukaj)(?![\p{L}\p{N}])/iu;
// A search by voice asks for the microphone, one by picture for a file. On the French page of Google "Utiliser la recherche vocale" was taken for the
// search button, and Safari asked "Allow google.com to use your microphone?" (s1 and s3, 27 Dec 2026). Never pressed, in no language.
const NOT_TYPED = /voice|speech|speak|dictat|microph|mikrof|micróf|microf|\bmicro?\b|vocal|voix|\bvoce\b|\bvoz\b|sprach|stimme|spraak|\bstem\b|röst|głos|audio|image|imagen|immagin|\bbild|afbeelding|obraz|photo|foto|\blens\b|camera|caméra|cámara|kamera/iu;
const BROWSER = /address|smart search|website name|adresse|url|find on page|rechercher ou saisir|barre d.adresse/i;
const OPEN_MS = 1200, EVERY_MS = 60;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const words = (e) => [e.name, e.help, e.id, e.value].filter(Boolean).join(" ");

/** The site's search field in a page's tree, and the button that would bring one up: {field, button}, null where there is none. */
export function searchIn(tree) {
  const els = String(tree).split("\n").map(readLine).filter(Boolean), web = els.findIndex((e) => /^(?:html content|web area)$/.test(e.role));
  const after = web < 0 ? els : els.slice(web + 1), end = after[0]?.depth > els[web]?.depth ? after.findIndex((e) => e.depth <= els[web].depth) : -1; // behind the page comes Safari's own bar again
  const page = end < 0 ? after : after.slice(0, end), off = (e) => e.states?.includes("disabled");
  const fields = page.filter((e) => FIELD.test(e.role) && !off(e) && !BROWSER.test(words(e)));
  // YouTube and Reddit give their bar no name: the word stands as a text of its own right behind it.
  const beside = (e) => { const next = page[page.indexOf(e) + 1]; return !words(e) && !!next && /^(?:text|button)$/.test(next.role) && next.name.length + next.value.length < 40 && SAYS.test(words(next)); };
  return {
    field: fields.find((e) => /search/.test(e.role)) ?? fields.find((e) => SAYS.test(words(e))) ?? fields.find(beside) ?? null,
    button: page.find((e) => /^(?:button|link|menu button|toggle button|pop up button)$/.test(e.role) && SAYS.test(e.name) && e.name.length < 60 && !NOT_TYPED.test(words(e)) && !off(e)) ?? null,
  };
}

/** Types `text` into the site's own search bar and starts the search. False when the page has none. */
export async function searchHere(x, app, text) {
  let { field, button } = searchIn(await x.ax(app));
  if (!field && button) {
    await x.click(app, button.n);
    for (const end = Date.now() + OPEN_MS; !field && Date.now() < end; await pause(EVERY_MS)) ({ field } = searchIn(await x.ax(app)));
  }
  if (!field) return false;
  await x.click(app, field.n);
  await x.key(app, "cmd+a");
  await x.type(app, text);
  await x.key(app, "Return");
  return true;
}

const ASKS = ["search_query", "q", "query", "search", "_nkw", "k", "keyword", "keywords", "term", "search_text", "searchTerm", "s"];
const host = (u) => { try { return new URL(u).host.replace(/^(?:www|m)\./, ""); } catch { return null; } };

/** The words an address searches for on its own site, or null when it is no search. */
export function searchedFor(url) {
  try {
    const u = new URL(url);
    if (/(?:^|\/)(?:intent|share\w*|send|compose|login|signin|auth\w*|redirect)(?:\/|$)/i.test(u.pathname)) return null; // words to send, not to look for
    for (const k of ASKS) { const v = u.searchParams.get(k)?.trim(); if (v && v.length <= 120 && !/^\d+$/.test(v)) return v; }
  } catch { /* no address */ }
  return null;
}

/** Goes to an address inside the site that is already open: a search goes through the site's own bar. False when that is not possible here. */
export async function searchInside(x, app, url) {
  const text = searchedFor(url);
  if (!text || typeof x?.ax !== "function" || typeof x.page !== "function") return false;
  const at = (await x.page(app).catch(() => null))?.url;
  if (!at || host(at) !== host(url)) return false;
  return searchHere(x, app, text).catch(() => false);
}
