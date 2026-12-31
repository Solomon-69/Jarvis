// "Draw it again", "try again, draw a lion", "no, not that, a real tiger", "that's not a tiger": the last picture is to be drawn anew, from another
// photo. On 31 December 2026 none of these reached the drawing tool: they went to an AI, which put stick figures together from shapes.
import { styleWish } from "./style.js";
import { wantsDrawing } from "./words.js";

const RECENT_MS = 20 * 60_000;
const END = "(?=[\\s,.!;:-]|$)", GAP = "[\\s,.!;:-]*";
const FILLER = `(?:no|nope|nah|oh|ugh|well|so|ok(?:ay)?|hey|jarvis|please|sorry|wait|stop|come on|and|but|yes|yeah|just|now|then|can you|could you|would you|will you|go (?:and|on))${END}`;
const THING = "[^,.!;]{1,40}";
/** What says that the picture was not the right one. */
const REJECT = `(?:not (?:that|this|it)(?: one| picture| photo)?|(?:that|this|it)(?:'s| is| was)? ?(?:not|isn't|wasn't)(?: (?:what|the one) i (?:said|asked for|wanted|meant)| (?:it|right|good|correct)| (?:an?|the) ${THING})|not (?:an?|the) ${THING}|(?:that|this|it)(?:'s| is| was) (?:(?:the|a|all|completely|totally) )?(?:wrong|bad|terrible|awful|ugly)(?: one| picture| photo| animal| person| thing)?|(?:that|this|it) looks? (?:wrong|bad|terrible|awful|ugly|nothing like ${THING})|(?:the )?wrong (?:one|picture|photo|animal|person|thing)|i (?:don't|do not) (?:like|want) (?:it|that|this)(?: one| picture)?|(?:that|this) (?:isn't|is not) (?:an?|the) ${THING})${END}`;
const ONCE_MORE = `(?:(?:please )?try (?:it |that )?(?:again|once more|one more time)|(?:once|one) more(?: time)?|again|start (?:over|again))${END}`;
const LEAD = new RegExp(`^(?:${GAP}(?:${FILLER}|(${REJECT})|(${ONCE_MORE})))`, "i");
const SAME = /^(?:(?:re-?)?(?:draw|paint|sketch|do|make|try|give me|show me|use|take|i (?:want|need|'d like))\s+)(?:me )?(?:it|that|this|that one|this one|the same(?: (?:thing|one|picture))?|the (?:picture|drawing)|(?:another|a (?:new|different|better|second)|the next)(?: (?:one|picture|photo|drawing|version))?)(?:\s+(?:again|anew|once more|one more time|over|from (?:the )?(?:start|scratch|beginning)|(?:from|with|using) (?:another|a (?:new|different|better)) (?:photo|picture|image|one)|properly|right|better|please|for me|now))*$|^(?:another|a (?:new|different|better))(?: (?:one|picture|photo|drawing))(?: please)?$|^redraw$/i;
/** "It" alone is no wish for a new picture: "draw it", "do that". */
const PLAIN = /^(?:draw|paint|sketch|do|make|try|give me|show me|use|take|i (?:want|need|'d like))\s+(?:me )?(?:it|that|this|that one|this one|the (?:picture|drawing))$/i;
const NAMED = /^(?:(?:i (?:said|meant|want(?:ed)?|asked for)|it should be|make it|rather)\s+)?((?:an?|the|some)\s+[^,.!?]{2,80}|\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)+(?:\s+\p{L}+){0,4})$/u;
/** A change to the picture that is there, not another picture: "a red one", "a hat on him". */
const PART = /\b(?:ones?|him|her|it|them|his|its|their|more|less|bit|little)\b/i;
const THAT_IS = /^(?:no\W+)?(?:that|this|it)(?:'s| is) .{2,40}?,? (?:and )?not ((?:an?|the)\s+[^,.!?]{2,60})[.!]*$/i;
const SHOT = /^(?:an?|the|another) (?:photo|picture|image|drawing|painting|sketch) of [^,.!?]{2,80}[.!]*$/i;

/** { subject?, place?, style?, again: true } for a wish to have the picture drawn anew, else null. `drew`: the last thing asked for was a picture, so that a bare "try again" means it too. */
export function wantsAgain(words, { drew = true } = {}) {
  const said = String(words ?? "").replace(/’/g, "'").replace(/\s+/g, " ").replace(/\b(not) (?=\p{Lu}\p{L}+)/gu, "$1 the ").trim();
  if (!said || said.length > 200 || styleWish(said)) return null;
  const pick = (t) => { const w = wantsDrawing(t); return w ? { ...w, again: true } : null; };
  const instead = THAT_IS.exec(said);
  if (instead && drew) return pick(`draw ${instead[1]}`);
  let t = said, rejects = false, more = false;
  for (let m; t && (m = LEAD.exec(t)) && m[0].trim();) { rejects ||= !!m[1]; more ||= !!m[2]; t = t.slice(m[0].length); }
  t = t.replace(/^[\s,.!;:-]+|[\s,.!?;:-]+$/g, "");
  if (!t) return drew && (rejects || more) ? { again: true } : null;
  if (SAME.test(t)) return !PLAIN.test(t) || rejects || more ? (drew || /\b(?:draw|paint|sketch|picture|drawing|photo)\b/i.test(t) ? { again: true } : null) : null;
  if (!rejects && !more) return drew && SHOT.test(t) ? pick(`draw ${t}`) : null;
  const asked = pick(t);
  if (asked) return asked;
  const thing = drew && !PART.test(t) ? NAMED.exec(t)?.[1] : null;
  return thing ? pick(`draw ${thing}`) : null;
}

/** The picture asked for last, while words can still mean it. */
export const lastPicture = (rt, now = Date.now()) => (rt?.askedToDraw && now - rt.askedToDraw.at < RECENT_MS ? rt.askedToDraw : null);
/** The call that draws it anew, or null. `last`: the words of the task before this one. */
export function againCall(rt, words, last) {
  const was = lastPicture(rt);
  if (!was) return null;
  const w = wantsAgain(words, { drew: last === undefined || !!wantsDrawing(last) || !!wantsAgain(last) || (!!last && was.said === last) });
  return w && { name: "draw_picture", args: { ...w, subject: w.subject ?? was.subject, place: w.place && w.place !== "full" ? w.place : was.place ?? "full" } };
}
