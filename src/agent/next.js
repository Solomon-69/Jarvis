// Words said while a task runs: do they correct it, or ask for something else? Something else waits in line and is done next, one task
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

export const going = (run) => !!run && !run.result && !run.stopped;
