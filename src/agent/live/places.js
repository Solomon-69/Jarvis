// The sites and apps a sentence names to go to, wherever they stand in it: "It needs some music. Open Song Maker from Chrome Music Lab, and
// write a calm tune" opens that page while the tune is still being described. Only what has a known address (sites.js) or is an app on this Mac:
// a site that was only heard is left to whoever knows it, for a name spelt wrong can be somebody else's page.
import { bare, wordsOf } from "./certain.js";
import { turnsIn } from "./corrections.js";
import { begins, ends, later } from "./searches.js";
import { mapsAt, siteAddress } from "./sites.js";

const VERBS = [["open", "up"], ["open"], ["launch"], ["go", "on", "to"], ["go", "to"], ["go", "on"], ["head", "to"], ["visit"], ["pull", "up"], ["bring", "up"], ["load"]];
const MOST_WORDS = 7;
/** What follows is written down as it is said. */
const WRITTEN = /\b(?:note|saying|says|type|remind|reminders?|message|e-?mail|text (?!edit)\w+|tweet|reply|dictate)\b/i, WRITES = /\bwrites?\b(?!.*,)/i;
const IN = /\s+(?:in|on|with|using)\s+(?:(?:a|the)\s+)?(?:new\s+|another\s+)?(?:tab|window|browser|google chrome|safari|chrome|firefox|edge|brave|arc)(?:\s+(?:of|in)\s+\p{L}+)?$/iu;
const BROWSER = /\b(safari|google chrome|chrome|firefox|edge|brave|arc)\b/i, NAMES = { safari: "Safari", chrome: "Google Chrome", "google chrome": "Google Chrome", firefox: "Firefox", edge: "Microsoft Edge", brave: "Brave Browser", arc: "Arc" };

/** "songmaker from Chrome Music Lab", "excaladraw.com in a new tab" -> { url } or { app }, or null when it is nothing known. */
export function known(words, plan) {
  let t = String(words).replace(/^[\s,.;:!?"“”]+|[\s,;:.!?"“”]+$/g, "").replace(/\s+(?:instead|please|for me)$/i, "").replace(IN, "").replace(/^(?:the|my)\s+/i, "");
  const map = mapsAt(t);
  if (map) return { it: t, url: map, whole: true };
  const from = /^(.+?)\s+(?:from|on|at|in|by)\s+(?:the\s+)?(.+)$/i.exec(t);
  if (from && siteAddress(from[2]) && siteAddress(from[1])) t = from[1];
  const url = siteAddress(t);
  if (url) return { it: t, url, ...(/^google maps$/i.test(t) && { whole: true }) }; // "… at the Royal Mile" may follow
  const calls = /\.\p{L}{2,}$/u.test(t) ? null : plan(`open ${t}`, {})?.calls;
  return calls?.length === 1 && calls[0].name === "show_app" && calls[0].args.app !== "browser" ? { it: t, open: calls[0].args.app } : null;
}

/** [{ q, it, url | open, app, words, from, to, closed }] in the order they are said; `closed` once something else has begun after it. */
export function placesIn(text, plan) {
  const all = wordsOf(text), plain = all.map(bare), out = [], turns = turnsIn(text);
  const upTo = (i) => { let k = i; while (k < all.length && !(k > i && ends(all[k - 1])) && !["and", "then", "also"].includes(plain[k]) && k - i < MOST_WORDS) k++; return k; };
  for (let i = 0; i < all.length; i++) {
    const n = VERBS.find((v) => v.every((w, k) => plain[i + k] === w))?.length;
    if (!n || !begins(all, plain, i)) continue;
    const before = all.slice(0, i).join(" "), clause = before.split(/[.!?]\s+/).at(-1);
    if (WRITTEN.test(before.replace(/\btext ?edit\b/gi, " ")) || WRITES.test(clause) || later(clause)) continue;
    let from = i + n, to = upTo(from), hit = known(all.slice(from, to).join(" "), plan);
    // "Open Notes, no Reminders", with no pause after "no": it turns round when what follows can be opened as well, as split.js reads it.
    const noPause = () => plain[to] === "no" && known(all.slice(to + 1, upTo(to + 1)).join(" "), plan) ? { at: to, words: 1 } : null;
    const turn = turns.find((t) => t.at === to && t.kind !== "instead") ?? noPause();
    if (turn) { // "open Notes, no, TextEdit": the new words, or nothing until they are there
      from = turn.at + turn.words;
      while (["open", "go", "to", "the"].includes(plain[from])) from++;
      to = upTo(from);
      hit = known(all.slice(from, to).join(" "), plan) ?? (from >= all.length || to >= all.length ? null : hit);
    }
    if (!hit) continue;
    const said = all.slice(from, to).join(" "), app = BROWSER.exec(IN.exec(said.replace(/[\s,.;:!?]+$/, ""))?.[0] ?? "")?.[1];
    out.push({ q: hit.it, about: null, ...hit, words: said, from, to, closed: to < all.length, ...(app && { app: NAMES[app.toLowerCase()] }) });
    i = to - 1;
  }
  return out;
}
