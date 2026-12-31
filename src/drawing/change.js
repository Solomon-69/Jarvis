// "Give him a hat", "make the sky darker", "take that away again": something is to be different in the drawing, while it is drawn or afterwards.
// Claude looks at the picture that is drawn from and names the steps; JarvisDraw (Change.swift) carries them out on it, out of sight, and paints over
// what differs. One way for every wish: no list of things that can be asked for.
import { fetchPicture, findPictures } from "./pictures.js";
import { styleWish } from "./style.js";
import { asked } from "./asked.js";
import { UNFIT, wantsDrawing } from "./words.js";

export const CHANGE_MS = 40_000, AFTER_MS = 20 * 60_000;
const PHOTOS = 4, PHOTO_MS = 6000;

export const CHANGE_PROMPT = `You change a picture that Jarvis is drawing on a board. You get the picture, the same picture with lines at every tenth (numbers 10 to 90 in both directions), and what the user wants to be different. You answer with the steps that change it, as one line of JSON and nothing else.
Places are in hundredths of the picture, [x, y] from its top left corner, read from the lines. A "place" is "all", "subject" (the main person, animal or thing), "background" (all but that), or an outline [[x,y],…] of 8 to 40 points that follows the thing closely.
{"steps":[…]} with one or more of:
{"do":"svg","svg":"<svg …>","behind":0} - you draw it yourself, over the whole picture, on a transparent ground. Always viewBox="0 0 W H" with the picture's size in points (given with the words). Best for hats, glasses, clothes, beards, moustaches, moons, clouds, stars, rain, snow, birds, flags, words, signs, fireworks, small and simple things. Draw like a painter, realistic and rich: 10 to 60 shapes, gradients for light and shade from the same side as in the picture, highlights, the material's texture, a soft shadow where it touches (a dark shape with low opacity; no filters). It must sit exactly: a hat covers the top of the head and is as wide as the head needs, turned like the head. Colours as muted or bright as the picture's own. "behind":1 puts it behind the subject.
{"do":"photo","what":"red kite flying","box":[x,y,width,height],"turn":0,"behind":0} - a real photo of the thing is found, cut out and set into the box, standing on its lower edge. Only for whole animals, people, vehicles, furniture, plants, buildings: "what" is 1 to 4 words for a picture search. The box has the size the thing would really have there, further away is smaller.
{"do":"erase","place":…} - takes it away; what is behind is filled in from the surroundings. The outline is generous and includes its shadow.
{"do":"move","place":…,"to":[x,y],"scale":1.0,"turn":0,"copy":0} - moves it (its middle comes to "to"), makes it bigger or smaller, turns it. Without "to" it stays where it stands. "copy":1 leaves the first one there.
{"do":"colour","place":…,"to":"#rrggbb"} - another colour with the same light and shade: clothes, hair, eyes, cars, walls, sky.
{"do":"light","place":…,"bright":1.0,"contrast":1.0,"colourful":1.0,"tint":"#ffffff"} - time of day, weather, mood. Night: "all" bright 0.45 tint #8fa6ff, then moon, stars or lit windows by svg.
{"do":"face","mouth":0,"open":0,"brows":0,"frown":0,"eyes":0} - the same face with another expression, each -1 to 1: mouth 1 smiles, -1 is sad; open 0 to 1 opens it; brows 1 raises them; frown 1 is angry; eyes 1 wide open, -1 nearly closed. Smiling: mouth 0.9, eyes -0.15. Laughing: mouth 1, open 0.7, eyes -0.4. Surprised: open 0.8, brows 1, eyes 0.8. Only for a human face that is seen from the front or half from the side; for an animal draw with svg.
{"do":"background","what":"snowy mountains"} - another place behind the subject, from a photo.
Or, alone: {"finer":place} when the user wants more detail there. {"undo":true} when the last change is to be taken back. {"new":"a dog"} when they want another picture altogether. {"other":true} when the words are plainly not about the picture.
Several steps are carried out one after the other, each on the picture as the step before left it. Do what was asked and nothing else; everything not named stays. A wish that is open ("make it cooler", "more dramatic") you decide yourself: one or two clear, visible changes with taste. Only when it can't be done at all: {"cannot":"one short sentence to the user why"}.`;

const plain = (t) => String(t ?? "").toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}'" ]+/gu, " ").replace(/^\s*(?:(?:hey )?jarvis |please |now |ok(?:ay)? |and |also |oh |no |wait |actually |then |yes |great |nice |cool |perfect |can you |could you |would you |will you |i want you to |i'd like you to )+/, "").replace(/(?: please| jarvis| now| for me| as well| too)+\s*$/, "").replace(/\s+/g, " ").trim();
/** Words that name something of the Mac are not about the picture. */
const MAC = /\b(?:volume|sound|music|song|playlist|louder|quieter|screen|window|display|brightness|wi ?fi|bluetooth|focus|do not disturb|apps?|tabs?|browser|safari|chrome|spotify|e ?mails?|mails?|messages?|text (?!in|on|at|above|below|under|over)|reminders?|timers?|alarms?|calendar|events?|meetings?|appointment|notes?|files?|folders?|downloads?|desktop|dark mode|light mode|settings|keyboard|mouse|pointer|document|spreadsheet|website|page|trash|clipboard|screenshots?|weather forecast|the weather (?:in|for|today|tomorrow|now)|news|radio|podcasts?|videos?|movies?|lights? (?:on|off)|jazz|poem|story|essay|letter|translat\w*|todo|to do list|shopping list|call|faster|quicker|slower|voice)\b/;
const VERB = /^(?!(?:put on|turn (?:it |that |this )?(?:on|off)|give me|show me|let me|let us|let's|bring (?:me|up)|take me|make me|set (?:up|me)|write (?:an?|me|to|my|down)|open)\b(?! (?:more|less)\b| (?:his|her|its|their|the) (?:eyes?|mouth)))(?:add|put|give|make|turn|change|remove|take|erase|delete|get rid of|move|shift|replace|swap|colou?r|paint|draw|let|show|open (?:his|her|its|their|the) (?:eyes?|mouth)|close (?:his|her|its|their|the) (?:eyes?|mouth)|write|enlarge|shrink|rotate|flip|tilt|lower|raise|brighten|darken|lighten|sharpen|soften|blur|fix|improve|redo|dress|cover|fill|surround|place|set|have|undo|revert|bring|more|less|bigger|smaller|brighter|darker|sharper|softer|sadder|happier|cooler)\b/;
const SAYS = /^(?:(?:the|his|her|its|their|that|this) .{2,60} (?:should|needs?|must|has to|have to|could|can) |(?:it|he|she|they) (?:should|needs?|must|has to|have to|could) |i (?:want|would like|'d like|would prefer|'d prefer|like it|don'?t like|do not like) |i'd (?:like|prefer|rather)|without |with (?:an?|the|some|more|less|fewer) |(?:an?|some) .{2,40} (?:would be|in the|on the|on (?:his|her|its)|next to|behind|instead)|not so |too |the .{2,40} (?:is|are|looks?) (?:too|not|wrong|missing)|there should be |what about |how about )/;
const UNDO = /^(?:undo(?: (?:it|that|this|the last (?:change|one|thing)))?|take (?:it|that|this|the last (?:change|one|thing)) (?:back|away again|off again|out again)|revert(?: (?:it|that))?|go back|change (?:it|that) back|put (?:it|that) back|like (?:it was )?before|as it was(?: before)?|remove (?:that|it) again|back to how it was)$/;
/** Is something in the drawing to be different? A new picture ("draw a dog") is another task, "draw a hat on him" is not. */
export function wantsChange(words) {
  const t = plain(words);
  if (!t || t.length > 220 || UNFIT.test(t)) return false;
  if (UNDO.test(t) || styleWish(words)) return true;
  if (MAC.test(t)) return false;
  if (/^(?:draw|paint|sketch)\b/.test(plain(asked(words)))) return !wantsDrawing(words) || /\b(?:on|to|for|over|under|behind|beside|near|next to|around|with|in|into) (?:him|her|it|them|his|its|their)\b/.test(t) || /\b(?:also|too|as well)\b/i.test(String(words));
  return VERB.test(t) || SAYS.test(t);
}

/** Said at once, before anybody has thought about it. */
export function sure(words) {
  const t = plain(words).replace(/["]/g, "");
  if (UNDO.test(t)) return "OK, I take that back.";
  const thing = (s) => s.replace(/\bmy\b/g, "your").trim();
  if (styleWish(words)) return "Sure, I paint it again that way.";
  let m = /^(?:add|put|draw|paint|place|give (?:him|her|it|them|the \w+(?: \w+)?)) (.{2,50})$/.exec(t);
  if (m) return `Sure, adding ${thing(m[1])}.`;
  m = /^(?:remove|erase|delete|get rid of|take away|take out|take off) (.{2,50})$/.exec(t) ?? /^take (.{2,50}?) (?:away|out|off)$/.exec(t);
  if (m) return `Sure, ${thing(m[1])} ${/s$/.test(m[1]) && !/ss$/.test(m[1]) || / and /.test(m[1]) ? "go" : "goes"}.`;
  if (/^(?:give|show) /.test(t)) return "Sure, I'll do that.";
  m = /^make (.{2,30}?) ((?:look |a bit |much |more |less |even |slightly |way )*\w+)$/.exec(t);
  if (m) return `Sure, making ${thing(m[1])} ${m[2]}.`;
  return /^(?:more|less|bigger|smaller|brighter|darker|sharper|softer)\b/.test(t) ? `Sure, ${t}.`.slice(0, 80) : "Sure, I'll change that.";
}

/** The steps out of an answer, or null. */
export function stepsOf(answer) {
  const t = String(answer ?? ""), a = t.indexOf("{"), z = t.lastIndexOf("}");
  if (a < 0 || z < a) return null;
  try { const o = JSON.parse(t.slice(a, z + 1)); return o.steps || o.finer || o.undo || o.new || o.other || o.cannot ? o : null; } catch { return null; }
}

/** Photos for the steps that need one, by themselves and at once. */
async function withPhotos(steps, { find, get, log }) {
  return Promise.all(steps.map(async (s) => {
    if (!["photo", "background"].includes(s.do) || !s.what || UNFIT.test(s.what)) return s;
    const alone = s.do === "photo", list = (await find(s.what, { log }).catch(() => [])).slice(0, alone ? PHOTOS : 2);
    const all = await Promise.all(list.map((p) => get(p, { small: alone, wait: PHOTO_MS }).catch(() => null)));
    return { ...s, pictures: all.filter(Boolean).map((b) => b.toString("base64")) };
  }));
}

async function once(rt, it, words, { find, get, why }) {
  const { board } = it, log = (s) => rt.log?.(s), told = () => board.next("changed", "unchanged");
  if (UNDO.test(plain(words))) { const r = told(); board.tell({ change: "undo" }); return r; }
  const seen = board.next("view");
  board.tell({ view: true });
  const { pictures = [], width, height } = await seen;
  if (pictures.length < 2) return { event: "unchanged", why: "no picture" };
  if (!rt.changer) return { event: "unchanged", why: "no Claude", final: "For changes to a drawing I need Claude Code on this Mac." };
  const record = `The picture shows ${it.subject}. Its size is ${width} x ${height} points.${it.wishes?.length ? ` Changed so far: ${it.wishes.join("; ")}.` : ""}${why ? ` Your first answer did not work (${why}): choose another way.` : ""}`;
  const o = stepsOf(await rt.changer.ask(words, record, pictures.map((data) => ({ mimeType: "image/jpeg", data }))));
  log(`drawing: change ${o ? JSON.stringify(o.steps?.map((s) => s.do) ?? o).slice(0, 200) : "not understood"}`);
  if (!o) return { event: "unchanged", why: "no answer" };
  if (o.cannot) return { event: "unchanged", why: "cannot", final: String(o.cannot).slice(0, 200) };
  if (o.other || o.new) return { event: "unchanged", why: "other", fresh: o.new ? String(o.new).slice(0, 120) : undefined, final: o.new ? `Say “draw ${o.new}” for a new picture.` : "I didn't understand what to change." };
  if (o.undo) { const r = told(); board.tell({ change: "undo" }); return r; }
  if (o.finer) { const r = told(); board.tell({ finer: o.finer }); return r; }
  const steps = await withPhotos(o.steps, { find, get, log }), r = told();
  board.tell({ change: steps });
  return r;
}

/** One wish after the other. While it is drawn the drawing goes on meanwhile; what doesn't work then is tried once more after the last stroke. `say`: a sentence to the user. */
export function changeDrawing(rt, it, words, { say, find = findPictures, get = fetchPicture } = {}) {
  const t0 = Date.now();
  const work = async () => {
    let r = await once(rt, it, words, { find, get });
    if (r.event === "unchanged" && !r.final) {
      if (!it.whole && say) { say("Let me finish the drawing, then I'll change it."); (it.later ??= []).push(words); return; }
      r = await once(rt, it, words, { find, get, why: r.why });
    }
    rt.log?.(`drawing: “${words}” ${r.event} after ${Date.now() - t0} ms`);
    if (r.event === "changed") { it.did = true; (it.wishes ??= []).push(words); if (!r.drawing) it.paints = true; return; }
    it.other = r.why === "other";
    it.fresh = r.fresh; // "please draw a mountain lake with trees around it": another picture, drawn at once (31 Dec 2026)
    it.failed = r.final ?? "That change didn't work; say it in other words.";
    if (say && !it.whole) { say(it.failed); it.failed = null; }
  };
  const all = (it.changes ?? Promise.resolve()).then(work).catch((e) => { rt.log?.(`drawing: change ${e.message}`); it.failed = "That change didn't work."; });
  it.changes = all;
  return all;
}

/** After the last stroke: the wishes that had to wait. */
export async function laterChanges(rt, it) {
  while (it.later?.length) await changeDrawing(rt, it, it.later.shift());
}

/** The drawing that words can be about now: the one at work, or the last one while its window is open. */
export const drawingNow = (rt) => { const it = rt?.drawing ?? rt?.drawn; return it && !it.board.closed && (rt.drawing || Date.now() - it.at < AFTER_MS) ? it : null; };
