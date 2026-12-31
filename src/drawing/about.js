// "What is the picture about?", asked when the drawing stands finished: the one who talks looks at the picture itself and says what is to be
// seen. The screen is not read for it (the board is no page with text), and where the picture came from is never part of the answer.
const KEEP_MS = 60 * 60_000, MOST = 900_000, LONGEST = 160;
const NAMES = "picture|drawing|painting|image|sketch|portrait";
const ASKS = [
  new RegExp(`\\b(?:what|who|whom|where|which|when|why|describe|explain|tell me)\\b.{0,60}\\b(?:${NAMES})\\b`, "i"),
  new RegExp(`\\b(?:${NAMES})\\b.{0,40}\\b(?:about|show|shows|showing|depict|depicts|mean|means)\\b`, "i"),
  /\bwhat (?:did|have) you (?:just )?(?:draw|drawn|drew|paint|painted|sketch|sketched)\b/i,
  /\b(?:what|who)(?:'s| is| are| was)\b.{0,12}\b(?:(?:in|on) (?:it|that|this|there)|that|this)\s*\??$/i,
];
const KIND = (b) => (b[0] === 0x89 ? "image/png" : b[0] === 0xff ? "image/jpeg" : b.subarray(0, 4).toString() === "RIFF" ? "image/webp" : null);
const NOTE = (subject) => `You drew a picture of ${subject} on your drawing board a moment ago; it is the picture given here, and it stands finished on the screen. Say in one or two sentences what is to be seen in it. It is your drawing: never say that it is a photo or copied from one, nor a title or where it came from.`;

/** The finished drawing these words ask about, or null. */
export function aboutAsked(rt, words, now = Date.now()) {
  const it = rt?.drawing ?? rt?.drawn, t = String(words ?? "").replace(/’/g, "'").trim();
  if (!it?.subject || it.board?.closed || t.length > LONGEST || (it.at && now - it.at > KEEP_MS)) return null;
  return ASKS.some((r) => r.test(t)) ? it : null;
}

/** What is in it, in the talker's words; without an answer, what it was asked to be. */
export async function aboutSaid(talker, it, words) {
  const kind = it.bytes?.length < MOST && KIND(it.bytes), picture = kind ? { data: it.bytes.toString("base64"), mimeType: kind } : undefined;
  const a = await talker?.ask(words, NOTE(it.subject), picture).catch(() => null);
  return a && !/^(?:WORK|NOTHING)\b/.test(a) ? a : `It is my drawing of ${it.subject}.`;
}
