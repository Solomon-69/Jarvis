// "Um, right, we're watching a film so make the screen dark and turn the sound up to like eighty, no seventy": what is asked, in the plain
// words the instant patterns know (instant.js), so it runs at once and without a model. Only the wrapping is taken off; when
// anything else is left over the patterns do not match and the brain reads the words as they were said. Never used on words that
// are to be written, sent or searched.
import { settled } from "./settled.js";

const WRITES = /\b(?:notes? (?:that|saying|called)|write|type|say(?:ing|s)?|search|look up|google|message|email|mail|text|remind|reminder|document|calendar)\b|["“”]/i;
const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NUMBER = new RegExp(`\\b(?:(a |one )?hundred|(${Object.keys(TENS).join("|")})(?:[ -](${ONES.slice(1, 10).join("|")}))?|(${ONES.join("|")}))\\b`, "gi");
export const digits = (s) => s.replace(NUMBER, (all, _h, ten, one, small) => (small ? ONES.indexOf(small.toLowerCase()) : ten ? TENS[ten.toLowerCase()] + (one ? ONES.indexOf(one.toLowerCase()) : 0) : 100));

/** `text` without the wrapping of speech, or null when it asks for words to be written or looked up. */
export function plainWords(text) {
  if (WRITES.test(String(text ?? "")) || String(text).length > 220) return null;
  let s = settled(text).replace(/’/g, "'").replace(/[.!?]+$/, "");
  s = s.replace(/^.*?\b(?:watching|going|trying|having|starting|about to)\b[^,]*?,?\s+so\s+(?=(?:can you |could you |please )?(?:make|turn|set|open|mute|switch|put|close|quit)\b)/i, "");
  s = s.replace(/\b(?:um+|uh+|er+m?|like|just|please|for me|a (?:little )?bit|a little|a touch|okay|ok|right|so|well|now|maybe)\b,?\s*/gi, " ").replace(/^[\s,]+/, "").replace(/\s+/g, " ");
  s = digits(s).replace(/,\s*(\d+)(?:'s| is)? (?:fine|good|ok|enough)$/i, "").replace(/\b(\d+) per ?cent\b/gi, "$1%");
  s = s.replace(/\b(?:turn|put|bring|get)\s+(?:the )?(?:sound|volume|it) (?:up|down) to (\d+%?)/gi, "volume to $1").replace(/\b(?:turn|put|bring) (?:up|down) (?:the )?(?:sound|volume) to (\d+%?)/gi, "volume to $1").replace(/\b(?:set|put) (?:the )?sound (?:to|at) (\d+%?)/gi, "volume to $1");
  s = s.replace(/\b(?:make|turn|get) (?:the |my )?(?:screen|mac|computer|it|everything|display) (dark|light)\b(?! mode)/gi, "turn on $1 mode");
  return s.replace(/\s+/g, " ").replace(/\s+,/g, ",").replace(/[\s,]+$/, "").trim();
}
