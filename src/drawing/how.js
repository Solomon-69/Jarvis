// "How did you draw that?": told from what was really done, not by an AI that only sees the words of this conversation.
const KEEP_MS = 60 * 60_000;
const HOW = [
  /\bhow (?:did|do|are|were|could|can|have) you\b.{0,40}\b(?:draw|drew|drawn|drawing|paint|painted|painting|sketch|make (?:that|this|the) (?:drawing|picture|painting))\b/i,
  /\bhow (?:was|is|did) (?:it|that|this|the (?:drawing|picture|painting))\b.{0,20}\b(?:drawn|painted|made|done)\b/i,
  /\b(?:did|do|are|were|have) you\b.{0,30}\b(?:copy|copied|copying|trace|traced|tracing|use|using)\b.{0,30}\b(?:photo|photograph|picture|image|template|original|it|that|this)\b/i,
  /\b(?:what|which) (?:photo|photograph|picture|image)\b.{0,30}\b(?:draw|drew|paint|painted|copy|copied|use|used|from|after)\b/i,
];
const DRAWN = /\b(?:draw\w*|drew|paint\w*|sketch\w*|photo\w*|picture|image|cop(?:y|ied|ying)|trac(?:e|ed|ing))\b/i;

/** The drawing the words ask about, or null. */
export function howAsked(rt, words, now = Date.now()) {
  const it = rt?.drawing ?? rt?.drawn, t = String(words ?? "").replace(/’/g, "'");
  if (!it?.picture || t.length > 160 || (it.at && now - it.at > KEEP_MS)) return null;
  return DRAWN.test(t) && HOW.some((r) => r.test(t)) ? it : null;
}

/** One or two sentences to say aloud. */
export function howDrawn({ picture: p, wishes = [], style }) {
  const way = "stroke by stroke on an Excalidraw board with my own pointer, the big shapes first and the fine details last";
  const manner = style ? ` In ${style.name ?? "that manner"}${style.say ? `: with ${style.say.replace(/^with /, "")}` : ""}.` : "";
  if (p.own) return `I found no good photo, so I thought the picture up myself and painted it ${way}.${manner}`;
  const by = p.by ? ` by ${p.by}` : "", at = p.from ? `, from ${p.from}` : "";
  return `I copied a free photo I found online, “${p.title}”${by}${at}. I painted it ${way}.${manner}${wishes.length ? " What you asked me to change isn't in the photo." : ""}`;
}
