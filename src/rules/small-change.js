// "The scarf was blue, not red. Put that right in the list": the list was a file of the person's own, and the rule against writing over files left it wrong
// (thanks, 27 Dec 2026). A correction is not writing over: every line stays, one or two of them with a few other words. Only that is let through, only
// when the person asked for a change of this very file, and everything else still needs the word "replace". In doubt: no.
import { basename, extname } from "node:path";

const VERB = "(?:put (?:that|it|this|them|those) right|correct (?:it|that|this|them|the|my)|change|fix|amend|adjust|make (?:it|that|them)|corrige[rz]?|corrija|modifie[rz]?|changez|cambia|cambie|modifica)";
const ASKED = new RegExp(`(?:^|[.,;:!?]\\s*|\\b(?:and|then|please|now|you|et|puis|y|por favor)\\s+)${VERB}\\b|\\b(?:write|put|set)\\b[^.!?]{1,60}\\binstead\\b(?! of)`, "i"); // "on the even ones write Checked: no instead" (28 Dec 2026)
const NOT = new RegExp(`\\b(?:don['’]?t|do not|never|without|no need to|shouldn['’]?t|mustn['’]?t|ne)\\b[^.!?]{0,40}\\b(?:chang|fix|correct|amend|adjust|put|corrig|modifi)|\\bno (?:cambi|corri|modifi)`, "i");
const KINDS = /\b(?:one|card|bill|list|letter|file|page|document|text|note|recipe|plan|table|both|liste|lettre|fichier|texte|lista|carta|archivo|texto)s?\b/i;
const linesOf = (t) => String(t).replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
const words = (l) => String(l).toLowerCase().match(/[\p{L}\p{N}]+(?:[.,:]\p{N}+)*/gu) ?? [];
const LINES = 2, WORDS = 3, NEW_WORDS = 6;

/** "Something is wrong in the bill. Find the mistake and put it right": they cannot say the right number, finding it is the task (28 Dec 2026). */
const FIND = /\b(?:find|look for|spot|search for|trouve[rz]?|cherche[rz]?|encuentra|busca)\b[^.!?]{0,60}\b(?:mistakes?|errors?|wrong|slips?|erreurs?|fautes?|error(?:es)?)\b/i;
/** What `a` has and `b` has not, each as often as it is missing. */
const missing = (a, b) => { const left = [...b]; return a.filter((w) => { const i = left.indexOf(w); if (i < 0) return true; left.splice(i, 1); return false; }); };

/** Whether `next` is `old` with a few words put right: no line gone, two changed at most, three words taken out at most, and no number changed or lost
 *  that the person did not say, unless they asked for a mistake to be found: then one number of a line may become another one. */
export function smallChange(old, next, said = "") {
  const a = linesOf(old), b = linesOf(next), spoken = new Set(words([said].flat().join(" "))), find = [said].flat().some((s) => FIND.test(String(s ?? "")) && !NOT.test(String(s ?? "")));
  if (/\uFFFD/.test(old) || b.length !== a.length || !a.some((l) => l.trim())) return false; // read in the wrong alphabet: its accents would be lost for good
  let lines = 0, out = 0, came = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (a[i].toLowerCase() === b[i].toLowerCase()) { lines++; continue; } // only capital letters
    const was = words(a[i]), now = words(b[i]), gone = missing(was, now), fresh = missing(now, was);
    if (!was.length || gone.length * 2 > was.length || (!gone.length && !fresh.length)) return false;
    const number = (w) => /^\p{N}+(?:[.,:]\p{N}+)*$/u.test(w), swapped = find && gone.length === 1 && fresh.length === 1 && number(gone[0]) && number(fresh[0]); // one number for one, the words beside it stay
    if (!swapped && gone.some((w) => /\p{N}/u.test(w)) && !fresh.some((w) => /\p{N}/u.test(w) && spoken.has(w))) return false;
    if (!swapped && fresh.some((w) => /\p{N}/u.test(w) && !spoken.has(w))) return false;
    lines++; out += gone.length; came += fresh.length;
  }
  return lines > 0 && lines <= LINES && out <= WORDS && came <= NEW_WORDS;
}

/** The person asked for something to be changed, not against it, and spoke of this file: by its name, or as "the list", "the letter". */
export function asksForChange(said, file = "") {
  const name = words(basename(String(file), extname(String(file)))).filter((w) => w.length > 3);
  return [said].flat().some((s) => { const t = String(s ?? ""), w = words(t); return ASKED.test(t) && !NOT.test(t) && (KINDS.test(t) || name.some((n) => w.includes(n))); });
}
