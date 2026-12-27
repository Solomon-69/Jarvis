// "And put at the very end …" says where, and what is still to come: it is not acted on yet, and the words after it are the text itself, "please"
// included, never a request of their own (a wedding toast, 27 Dec 2026: "please raise your glasses" was cut off and lost its "please").
// "Paste at the end" is whole: the clipboard is meant.
const SAYS = "(?:put|add|write|type|place|append)", AT = "(?:in|at|on|to|into|under|underneath|below|above|after|before|next to|right at|down at|beneath)";
const PLACE = "(?:end|bottom|top|start|beginning|foot|head|line|title|heading|middle)", OF = "(?: of (?:the |my |this |that )?(?:note|page|document|text|letter|list|speech|table|message|mail|email))?";
const RE = new RegExp(`^\\W*(?:(?:jarvis|hey|ok(?:ay)?|so|um+|uh+|and|then|please|now|also)\\W+)*(?:(?:can|could|would) you (?:please )?)?${SAYS}(?: ${AT})+ (?:(?:the |its )?(?:very |bottom |last |first )*${PLACE}${OF})\\W*$|^\\W*(?:(?:and|then|please|now|also)\\W+)*${SAYS} (?:right )?(?:under|underneath|below|above|beneath|next to) (?:it|that|this|them)\\W*$`, "i");
export const onlyWhere = (text) => RE.test(String(text ?? "").replace(/’/g, "'"));
