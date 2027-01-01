// "Create a new desktop folder named Summer photos", "I need a folder on the desktop, call it Summer photos": one new folder, its name and where it
// goes, in whatever order they are said. Only the first way of saying it went without the AI (M2, 27 Dec 2026). A folder that is to go into another
// one, or a name that holds more than a name, is for Claude.
const PLACE = "(?:the |my )?(desktop|documents|downloads)(?: folder)?", IN = "(?:on|in|inside|onto|into)", NAMED = "(?:called|named|with the name|by the name of|(?:and |please |just )*(?:call|name) (?:it|that))";
const WANT = "(?:(?:make|create|add|start|set up|give|get)(?: me| us)?|i need|i want|i'd like|i would like|we need|let's (?:make|have))";
const SHAPE = new RegExp(`^(?:${WANT} )?(?:a |an |another |one )?((?:new |empty |fresh )*)(?:(desktop|documents|downloads) )?folder(?:,? ${IN} ${PLACE})?[,.;]? ${NAMED} (.+?)(?:,? ${IN} ${PLACE})?$`, "i");
const NO_NAME = /\b(?:in|into|inside|on|under|next to|with|for all|from)\s+(?:the|my|that|this|it|our|a|all|every)\b|[,;:/]|[.!?]\s|\b(?:then|please)\b|\band\s+(?:make|put|move|open|copy|show|add|save|create|call|delete|write|drag)\b/i, MOST = 6;

// No name yet, or more than a name: "call it what you like", "named after my dog", "named Receipts to hold the receipts".
const LOOSE = /^(?:what|whatever|something|anything|after|as|how|like|it|that|this)\b|\s(?:to (?:hold|keep|put|store|collect|have|save)|that|which|where|so|because|if)\b/i;

/** { name, in? } or null. */
export function folderWords(said) {
  const t = String(said ?? "").trim().replace(/’/g, "'").replace(/[.!?]+$/, ""), m = SHAPE.exec(t);
  if (!m || (!new RegExp(`^${WANT}\\b`, "i").test(t) && !m[1].trim())) return null;
  // "called, uh, Holiday Plans" is heard as "called A Holiday Plans": no "a" stands before more than one.
  const name = m[4].trim().replace(/^["“”']+|["“”']+$/g, "").trim().replace(/^(?:uh+|um+|er+m?|an?)[, ]+(?=.*[^sui]s$)/i, "").replace(/^(?:uh+|um+|erm)[, ]+/i, ""), at = (m[2] ?? m[3] ?? m[5])?.toLowerCase();
  if (!name || NO_NAME.test(name) || LOOSE.test(name) || name.split(/\s+/).length > MOST) return null;
  return { name, ...(at && { in: at }) };
}
