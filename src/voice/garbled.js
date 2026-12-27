// The recogniser knows 25 languages and now and then takes a short English question for another one: "How old is Simba?" came as "Här lägger
// simbörn" (27 Dec 2026). The agent rightly found no request in it, and nobody answered. A person would say "sorry, what was that?".
const SMALL = { // the small words of the languages Jarvis speaks: they tell a language better than anything else
  en: "the a an is are was were do does did you i to of in on it that this what which who how where when and for my me we our put make add now all with at one say said please have has can could would",
  fr: "le la les un une des est sont était je tu il elle nous vous de du dans sur et pour mon ma mes que qui quoi quel quelle comment où quand avec au aux ce cette pas s'il fait",
  es: "el la los las un una es son era yo tú él ella nosotros de del en y para mi mis que quién qué cuál cómo dónde cuándo con al este esta no por favor hay",
  de: "der die das ein eine ist sind war ich du er sie wir von im in auf und für mein meine was wer wie wo wann mit zu dem den nicht bitte mach",
};
const SETS = Object.fromEntries(Object.entries(SMALL).map(([k, v]) => [k, new Set(v.split(" "))]));
const OWN = { en: /^[\x00-\x7f‘’“”–—…£€]*$/, fr: /^[\x00-\x7fàâäæçéèêëîïôœùûüÿ‘’“”«»–—…£€]*$/i, es: /^[\x00-\x7fáéíñóúü¿¡ºª‘’“”«»–—…£€]*$/i, de: /^[\x00-\x7fäöüß‘’“”„–—…£€]*$/i };
const LONGEST = 9; // words; a longer sentence of another language was meant like that
const wordsOf = (t) => String(t ?? "").toLowerCase().replace(/’/g, "'").split(/[^\p{L}']+/u).filter(Boolean);

/** The language these sentences are in, or null while it is not clear. */
export function tongue(sentences) {
  const words = sentences.flatMap(wordsOf), n = Object.entries(SETS).map(([k, set]) => [k, words.filter((w) => set.has(w)).length]).sort((a, b) => b[1] - a[1]);
  return n[0][1] >= 3 && n[0][1] > n[1][1] * 1.5 ? n[0][0] : null;
}

/** A short sentence in letters the conversation's language does not have, without one small word of it: heard wrongly, not meant so. */
export function garbled(text, before = []) {
  const words = wordsOf(text), mine = tongue(before);
  if (!mine || !words.length || words.length > LONGEST) return false;
  return !OWN[mine].test(String(text).normalize("NFC")) && !words.some((w) => SETS[mine].has(w));
}

const AGAIN = { en: "Sorry, I didn't catch that. Can you say it again?", fr: "Pardon, je n'ai pas compris. Tu peux répéter ?", es: "Perdona, no te he entendido. ¿Lo repites?", de: "Entschuldige, das habe ich nicht verstanden. Sagst du es noch einmal?" };
export const askAgain = (before) => AGAIN[tongue(before)] ?? AGAIN.en;
