// "Again.", "Once more, please", "Do that again": the last request once more. One list for all who ask: agent/runs.js repeats it, agent/intent.js takes it as
// meant right after an answer, rules/judge.js lets it press the answer button of the game just played.
const LEAD = "(?:(?:and|now|ok(?:ay)?|please|yes)\\W+)*", TAIL = "(?:\\W+please)?\\W*$";
const ONCE_MORE = new RegExp(`^\\W*${LEAD}(?:again|once more|one more time|(?:do|play|run|start|repeat) (?:it|that|this)(?: once)? (?:again|more)|(?:the )?same again)${TAIL}`, "iu");
const REPEAT = /^(?:please )?(?:do|run|repeat) (?:that|it|this)(?: once)?[.!]?$/i;
/** Said in so many words. */
export const onceMore = (text) => ONCE_MORE.test(String(text ?? ""));
/** Also "repeat that". */
export const isAgain = (text) => onceMore(text) || REPEAT.test(String(text ?? "").trim());
