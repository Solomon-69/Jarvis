// What the two readers of this folder share: the sentence without its wrapping, in one line, with its capitals.
import { heardNames, plainSpeech } from "../plain-speech.js";

const LEAD = /^(?:(?:um+|uh+|er+m?|okay|ok|well|so|now|then|and|please|hey|hi|jarvis|thanks|alright|right|great|just)\b[\s,.!]*)+/i;
const ASK = /^(?:(?:can|could|would|will) you\b|(?:can|could|may) i(?= (?:see|have|get)\b)|i(?:'d| would) like (?:you )?to\b|i want (?:you )?to\b|i need you to\b|you can\b|let's\b|go ahead and\b)\s*/i;
const TAIL = /[\s,]*(?:\b(?:please|thanks|thank you|for me|now|will you|would you|if you can)\b)?[\s.!?]*$/i;
export const NOT = /\b(?:don't|do not|never|not|without|instead)\b/i, QUESTION = /^(?:how|why|what|when|where|who|which|is|are|was|were|did|does|do|should|has|have you)\b/i;

/** "…, so she can check it", "so that I can print it": why, not what. */
const WHY = /,? so (?:that )?(?:i|you|he|she|it|we|they|(?:my |the )?[\p{L}]+) (?:can|could|may|might|will|won't|don't|doesn't|have|has)\b.*$/iu;

/** `said` ready to be read, or "" for a question and for what is not to be done. */
export function asked(said) {
  let s = heardNames(plainSpeech(String(said ?? ""))).replace(/[’`]/g, "'").replace(/\s+/g, " ").replace(/\b(the|my|and|on|in|as|to),\s+/gi, "$1 ").replace(/\b(the|my|and|a) \1\b/gi, "$1").replace(WHY, "").trim();
  for (let i = 0; i < 3; i++) s = s.replace(LEAD, "").replace(ASK, "").replace(TAIL, "").trim();
  return !s || s.length > 200 || QUESTION.test(s) || NOT.test(s) ? "" : s;
}
