// "How many words is it now?" was answered from Claude's own counting: 85 for 83, 86 for 85 (speech, 27 Dec 2026). So a longer text says its exact number when it is written.
const LONG = 20;
/** Words as a person counts them: what stands between spaces and holds a letter or a number. */
export const wordsIn = (text) => String(text ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
export const typedNote = (text) => { const n = wordsIn(text); return n >= LONG ? `typed, ${n} words` : "typed"; };
