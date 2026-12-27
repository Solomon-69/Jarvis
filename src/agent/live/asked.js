// A thing to look up said as a question inside the sentence: "look up how tall Arthur's Seat is, and find out when the Louvre opens on Sundays".
// Before, only names of things were read ("the height of …"), so such a sentence was heard to its end with nothing opened (speak-early, 27 Dec 2026).
import { bare } from "./certain.js";

const ASKS = /^(?:how|what|when|where|who|which)$/, FEWEST = 3, MOST = 14;
// Of the person's own things, or of a thing said before: nothing for the web.
const OWN = /\b(?:i|i'm|i've|we|you|he|she|they|my|mine|our|your|his|their|it|its|it's|this|that|these|those|them|him|there|here|files?|folders?|notes?|e-?mails?|messages?|tabs?|windows?|desktop|calendar|mac|computer|jarvis)\b/i;
// Said so far, and more is coming: "how tall Arthur's …", "how old the …".
const HANGS = /(?:'s|\b(?:and|or|but|so|then|of|the|a|an|in|at|to|for|from|by|on|with|many|much|how|what|when|where|who|which))$/i;
// "how tall is, …": the recogniser put a stop where the name was still to come.
const HALF = /^\S+(?:\s+\S+)?\s+(?:is|are|was|were|does|do|did|has|have|had|can|will)$/i;
const JOIN = new Set(["and", "then", "but", "so"]);
const ends = (w) => /[,.;:!?…]["”’)]*$/.test(w), stops = (w) => /[.!?;…]["”’)]*$/.test(w);

/** The question that begins at word `i`, after a verb of search: { it, from, to, closed, good }, or null when none begins there. `web`: the verb itself
 * says it is for the web ("look up", "google"); "find out" needs a name in it. `next(k)`: does another thing to do begin at word k? */
export function askedAt(all, plain, i, { web = true, next = () => false } = {}) {
  if (!ASKS.test(plain[i] ?? "")) return null;
  let to = i, closed = false;
  for (; to < all.length; to++) {
    if (to > i && JOIN.has(plain[to]) && (ASKS.test(plain[to + 1] ?? "") || next(to + 1))) { closed = true; break; }
    if (ends(all[to])) { to++; closed = to < all.length || stops(all[to - 1]); break; }
  }
  const said = all.slice(i, to).join(" "), it = said.replace(/[\s,.;:!?…"“”]+$/g, ""), n = to - i;
  const named = all.slice(i + 1, to).some((w) => /^["“(]?\p{Lu}/u.test(w) && bare(w) !== "i");
  return { it, words: said, from: i, to, closed, good: n >= FEWEST && n <= MOST && !HANGS.test(it.replace(/’/g, "'")) && !HALF.test(it) && !OWN.test(it) && (web || named) };
}
