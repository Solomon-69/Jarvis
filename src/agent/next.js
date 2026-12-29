// Words said while a task runs: do they correct it, or ask for something else? Something else takes over; what is added ("and …") waits in line, one task
// after the other, so the task that runs is finished first (runs.js said). Several at once would use up the user's plan faster.
import { plainRequest, plainRequestElsewhere, corrects } from "./intent.js";

const APART = /\b(?:meanwhile|in the meantime|after that|once (?:you(?:'re| are)|that(?:'s| is)) (?:done|finished)|when you(?:'re| are) (?:done|finished)|at the same time|in the background|while you(?:'re| are)|on the side|separately|(?:another|a different|a second|one more) (?:thing|task|job)|something else|en attendant|pendant ce temps|en même temps|autre chose|mientras tanto|al mismo tiempo|otra cosa)\b/i;
const BACK = /\b(?:it|its|them|they|those|these|that|this|ones?|instead|the (?:same|other|first|second|last|new|top|bottom|next)|le|la même|ça|celui|celle|eso|esto)\b/i;
const ELSEWHERE = /\b(?:research|look (?:up|into)|find out|google|search (?:the web|online|for)|weather|news|remind me|reminders?|timer|alarm|calendar|email|mail|notes?|spotify|music|play|open|who (?:is|was|won)|what(?:'s| is| are| was)|when(?:'s| is| was| does)|how (?:much|many|long|far|old)|recherche|cherche|météo|rappelle|ouvre|busca|recuérdame|abre)\b/i;
const NAMES = /\b(?:safari|chrome|notes|calendar|reminders|mail|finder|numbers|pages|keynote|textedit|freeform|maps|photos|music|spotify|messages|whatsapp|word|excel|powerpoint|quicktime|preview|shortcuts|youtube|google|amazon|wikipedia|github)\b/gi;
const named = (s) => new Set((String(s).toLowerCase().match(NAMES) ?? []));

/** Do these words, said while `running` (the words of that task) is going on, ask for something else? When in doubt they belong to it. */
export function apart(text, running = "") {
  const t = String(text ?? "").replace(/\u2019/g, "'").trim();
  if (APART.test(t)) return true;
  if (corrects(t) || BACK.test(t) || !(plainRequest(t) || plainRequestElsewhere(t) || ELSEWHERE.test(t))) return false;
  const here = named(running), there = [...named(t)];
  if (there.some((a) => here.has(a))) return false; // about the app the task is in
  return there.length > 0 || ELSEWHERE.test(t);
}

const plainWords = (text) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** The words of the task at work, heard once more: the same request, not the next one. The table was just ready when all was looked up again (28 Dec 2026). */
export function saidAlready(text, running = "") {
  const t = plainWords(text);
  return t.split(" ").length >= 5 && plainWords(running).includes(t);
}

/** The running request with more behind it ("… are open." and then "… are open. And what a ticket costs?"): the rest of it, never a second one. */
export function saysMore(text, running = "") {
  const t = plainWords(text), r = plainWords(running);
  return r.split(" ").length >= 4 && t.length > r.length && t.startsWith(`${r} `);
}

export const going = (run) => !!run && !run.result && !run.stopped;

// A game, or anything that goes on "until I say stop", has no end that the next request could wait for. "Play GeoGuessr", said while the aim training
// ran, was put in line behind it and never began: Jarvis went on aiming (27 Dec 2026). There the newest request wins at once.
const ENDLESS = /\b(?:until i (?:say|tell|stop)|forever|non-?stop|play(?:ing)?|gaming|(?:do|start|open|practi[sc]e|run|try) (?:\w+ ){0,5}(?:games?|trainer|training|test|quiz|puzzle)|jouer|joue|jugar|juega)\b/i;
const HAS_END = /\b(?:write|note about|research|report|list of|make|create|find|email|mail|compare|summari[sz]e|book|plan|tidy|organi[sz]e)\b/i;
const BEGINS = /^\W*(?:(?:no|nope|stop|okay|ok|hey|jarvis|please|now|and|then|actually|instead|(?:stop|quit|leave|end|forget) (?:that|it|this|the \w+(?: \w+)?)|can you|could you|would you|will you|i want(?: you)? to|i'd like(?: you)? to|let's)\b[\s,.!]*)*(?:play|open|go (?:to|on|onto)|do|start|practi[sc]e|try|begin|launch|switch to|change to|show me|joue|ouvre|va sur|juega|abre|ve a)\s+(.+)$/i;
const LATER = /\b(?:(?:don't|do not|without) stop|after (?:that|this)|once (?:you|that|it)|when you|when (?:it|that)(?:'s| is)|in the background|at the same time|meanwhile)\b/i;
const OF_ANY_GAME = new Set(("a an the one two three four five six seven eight nine ten of on in to at for with and or until till my me us you your i it its that this them again more another next new last same first level levels round rounds game games "
  + "try turn time times score point points number faster slower quicker better harder easier left right top bottom up down middle back button play playing start stop over once now please instead just quick quickly full screen fullscreen hard easy mode").split(" "));
// A number of one or two figures is a level; "2048" is a game.
const own = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((w) => w && !/^\d{1,2}$/.test(w) && !OF_ANY_GAME.has(w));

// "And remind me to …", "… as well": one more thing beside the work, so the work is finished first.
const ADDS = /^\W*(?:(?:oh|ok(?:ay)?|hey|jarvis|please)\b[\s,]*)*(?:and|also|plus|then|et|aussi|puis|y|tambi[eé]n)\b|\b(?:too|as well|aussi|tambi[eé]n)\W*$/i;

/** A question ends no work: it is answered beside it, or after it. */
const QUESTION = /^\W*(?:(?:hey|ok(?:ay)?|jarvis|so|by the way)\b[\s,]*)*(?:what|which|who|whose|when|where|why|how|is|are|was|were|do|does|did|has|have|had|qu\w+|combien|o[uù]|cu[aá]\w+)\b/i;

/** Do these words end the task at work, because they ask for something else? The newest order counts (Solomon, 29 Dec 2026): "Open the weather", said
 *  during a long task, is done at once. Only words that add something, or say that it can wait, stand in line. */
export function replaces(text, running = "") {
  const t = String(text ?? "").replace(/\u2019/g, "'").trim();
  if (LATER.test(t)) return false;
  if (!ENDLESS.test(running) || (HAS_END.test(running) && !/until i (?:say|tell|stop)/i.test(running))) return !APART.test(t) && !ADDS.test(t) && !QUESTION.test(t) && apart(t, running);
  const what = BEGINS.exec(t)?.[1];
  if (!what) return apart(t, running);
  const names = own(what), here = new Set(own(running));
  return names.length > 0 && !here.has(names[0]);
}
