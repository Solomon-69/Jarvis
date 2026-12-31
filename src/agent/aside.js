// What the user says while a task runs: a question is answered beside the task, which goes on without a pause; a change goes to the task.
// Plain cases are told apart by their words; the rest the talker decides (channel/claude-talker.js), which answers or says that it is work.
import { clockOf } from "./geoguessr/clock.js";
import { asksWhy, HOW, NO_NOTES, noteText, roundAsked } from "./geoguessr/notes.js";
import { slimRows, slimText } from "../fast/slim.js";
import { asks, plainText } from "./live/split.js";
import { corrects, SO_DO } from "./intent.js";

const LEAD = /^\W*(?:(?:hey |ok(?:ay)?,? )?jarvis|oh|and|so|by the way|btw|quick question|one question|also|um+|uh+|well|wait|sorry|just curious|tell me|do you know|can you tell me|could you tell me|i wonder)\b[\s,:]*/i;
const ASKING = /^(?:what|which|who|whom|whose|when|where|why|how|is|are|was|were|am|do|does|did|has|have|had|will|would|should|could|can|may|isn't|aren't|don't|didn't|quel\w*|qui|quand|o[uù]|pourquoi|comment|combien|est-ce|qu[eé]|cu[aá]l\w*|qui[eé]n|cu[aá]ndo|d[oó]nde|c[oó]mo|cu[aá]nt\w*|was|wer|wann|wo|warum|wie|welche\w*)\b/i;
const TO_DO = /^(?:can|could|would|will|may) you\b(?! (?:tell|say|explain|remember)\b)/i;
/** "Can I give them milk?" asks; "can we make it blue" may be an order: the talker decides (27 Dec 2026: taken for an order, answered 45 s later). */
const MAY_I = /^(?:can|could|would|will|may|should|must) (?:we|i|it|he|she|they)\b/i;

/** "and do the Brooklyn Bridge too": an order, though questions begin with "do" as well ("do the trains run on Sunday?"). */
const DO_IT = /^do (?:the|it|that|this|these|those|them|an?|one|another|both|all|some|my|not|so)\b/i;

const WORK = /^(?:(?:please|just|now|then|rather|instead|actually)\s+)*(?:skip|leave|do|use|swap|change|colou?r|keep|fill|give|let|try|go|hit|solve|finish|continue|carry|hurry|wait|take|draw|edit|replace|exchange|double|cut|drop|include|exclude|start|begin|repeat|undo|redo|don't)\b/i;

/** "question", "change" or "unsure". */
export function sort(words) {
  let t = String(words ?? "").replace(/\u2019/g, "'").trim(), lead = "";
  for (let m; (m = LEAD.exec(t)) && m[0].length < t.length; t = t.slice(m[0].length)) lead += m[0];
  if (TO_DO.test(t) || (DO_IT.test(t) && !/\?\s*$/.test(t))) return "change";
  if (MAY_I.test(t)) return /\?\s*$/.test(t) ? "question" : "unsure";
  if (ASKING.test(t)) return "question";
  if (/\btell me\b/i.test(lead)) return "unsure"; // "tell me your time when it's done"
  if (corrects(words) || asks(t) || WORK.test(t)) return "change";
  return "unsure";
}

const NEWS = 7; // words
const POINTS_BACK = /\b(?:he|she|they|it|its|him|her|them|his|hers|their|this|that|these|those|then|one|so)\b|(?<!\b(?:is|are|was|were) )\bthere\b/i;
/** A question and something to do, said in one breath: { question, rest }, or null. Only what ends with a question mark counts as a question here. */
export function halves(words) {
  const parts = String(words ?? "").trim().split(/(?<=[.?!])\s+/).filter(Boolean);
  if (parts.length < 2) return null;
  const isAsked = (p) => /\?$/.test(p) && plainText(p).split(" ").length > 3 && sort(p) === "question";
  const asked = parts.filter(isAsked), rest = parts.filter((p) => !isAsked(p));
  if (!asked.length || !rest.length) return null;
  const question = asked.join(" "), told = rest.join(" ");
  // News for the task is often no order: "they've swapped me, the Tuesday shift is now on Wednesday. How many shifts do I have?" (27 Dec 2026:
  // answered 36 s later, with the end of the task). A question that points back at the news ("is she allowed to?") stays with it.
  const news = plainText(told).split(" ").length >= NEWS && !POINTS_BACK.test(question);
  return news || rest.some((p) => sort(p) === "change" || SO_DO.test(p)) ? { question, rest: told } : null;
}

// What the user said earlier is asked for again ("which day did I say the rubbish goes out?", 27 Dec 2026: it stood after the 300 letters
// that were kept, and the answer took half a minute): their words are kept whole, as far as anybody speaks in one go.
const STEPS = 14, SCREEN = 1800, SAID = 1600, EARLIER = 6, THOUGHT = 300;
const brief = (s) => { const v = JSON.stringify(s); return v.length > 110 ? `${v.slice(0, 107)}…` : v; };
const cut = (s, n) => { const t = String(s ?? ""); return t.length > n ? `${t.slice(0, n)}…` : t; };

/** The task as the talker is told of it: what was asked, what was done, what is on the screen. */
export function record(run, { now = Date.now(), before = [], steps: most = STEPS } = {}) {
  const steps = (run.did ?? []).flatMap((d) => d.steps.map((s) => `${d.app}: ${brief(s)}`)), last = [...(run.latest ?? [])].at(-1);
  let screen = "";
  try { screen = last ? cut(slimText(slimRows(last[1])), SCREEN) : ""; } catch { screen = cut(last?.[1], SCREEN); }
  return [
    `It is ${new Date(now).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}.`,
    ...before.map((b) => `Before this task the user asked: “${cut(b.instruction, SAID)}”. Jarvis answered: “${cut(b.answer, 300)}”.`),
    `${run.result ? "The last task, which is finished" : `The task, running for ${Math.round((now - (run.stats?.started ?? now)) / 1000)} s and not finished`}: ${(run.told ?? run.said ?? [run.instruction]).map((s) => `“${s}”`).join(" Then: ")}`,
    run.result?.text ? `What Jarvis said at its end: “${cut(run.result.text, 400)}”` : "",
    steps.length ? `Steps carried out so far (${steps.length}${steps.length > most ? `, the last ${most}` : ""}):\n${steps.slice(-most).join("\n")}` : "No step was carried out yet.",
    run.thought ? `What you thought ${Math.round((now - run.thought.at) / 1000)} s ago: ${cut(run.thought.text, THOUGHT)}` : "",
    screen ? `On the screen of ${last[0]} when it last looked:\n${screen}` : "",
  ].filter(Boolean).join("\n");
}

const PICTURE_MS = 90_000;
/** The newest picture the task got, while it still shows what is there. */
export const lastPicture = (run, now = Date.now()) => {
  const fresh = run.seen?.data && now - run.seen.at < PICTURE_MS ? run.seen : null, p = fresh && !(run.drawn?.at > fresh.at) ? fresh : run.drawn ?? fresh; // what it drew stays to be asked about; a newer look at the screen comes first
  return p ? { data: p.data, mimeType: p.mimeType } : undefined;
};

/** What a call of the task leaves for the one who talks: its thought, and the picture it came back with. */
export function noteForTalk(run, args, result, now = Date.now()) {
  if (typeof args?.why === "string" && args.why.trim()) run.thought = { text: args.why.trim(), at: now };
  const p = result?.content?.findLast?.((c) => c.type === "image" && c.data);
  if (p) run.seen = { data: p.data, mimeType: p.mimeType ?? "image/png", at: now };
}

const ROOM = "\n(The microphone hears everybody in the room, and these words do not say that they are for you. When they fit the task or change what it is about, they are: WORK, or the answer. When they have nothing to do with it: NOTHING.)";
/** A round of GeoGuessr is open: its clock stands where an answer would. */
const inRound = (rt) => { const x = rt?.engine?.x ?? rt?.executor; return !!x && !!clockOf(x).from; };
/** "Why did you guess there?" while a game runs: the notes of that round go with the question, and the answer comes from them alone. */
function aboutRound(runs, words) {
  if (!inRound(runs.rt) || !asksWhy(words)) return null;
  const note = roundAsked(words);
  return { words: words + HOW, notes: `\nNotes of the round that is asked about:\n${note ? noteText(note) : `none. ${NO_NOTES}`}` };
}
const put = (runs, run, words, doubted) => { const round = aboutRound(runs, words); return round ? runs.talker.ask(round.words, record(run) + round.notes, lastPicture(run)) : ask(runs, run, words, doubted); };
const ask = (runs, run, words, doubted) => runs.talker.ask(doubted ? words + ROOM : words, record(run, { before: (runs.memory?.load?.() ?? []).slice(-EARLIER) }), lastPicture(run));

/** A question that sounds finished is thought about at once, while the app still waits whether more comes (about a second): the same words
 *  then find their answer on the way. One guess at a time; other words are asked anew. */
export function askAhead(runs, words) {
  const run = runs.active, key = plainText(words);
  if (!run || run.result || run.instant || !runs.talker || sort(words) !== "question" || key.split(" ").length < 3) return;
  if (runs.ahead?.open || (runs.ahead?.key === key && runs.ahead.run === run)) return;
  const a = runs.ahead = { key, run, open: true };
  a.answer = put(runs, run, words).catch(() => null).finally(() => { a.open = false; });
}

const TO_OTHERS = /\b(?:love you|see you|bye|good ?night|dinner'?s)\b/i;

/** Words that no rule takes as meant for Jarvis, said while a task runs ("his friend isn't coming after all, so clear that one", 26 Dec 2026:
 *  left out, and the form was wrong): the one who talks decides, who knows what the task is about. */
export function mayBeMeant(runs, run, words) {
  if (!runs.talker || !run || run.result || run.stopped || (run.instant && !run.long) || runs.room?.some || TO_OTHERS.test(words) || plainText(words).split(" ").length < 3) return false;
  runs.unsure = plainText(words); // whatever becomes of them, they give no leave for anything (delegate.js steer)
  if (sort(words) !== "change") runs.doubted = plainText(words); // "swap the sink and the cooker": an order, which needs nobody to ask
  return true;
}

const AFTER = "\n(The task is over; the user still talks with you, and gives no order here. News about a person, a time or a thing that any of the requests above is about, or one more thing that belongs with them (\"she takes a later train\", \"and Dad will take me on Sunday\"): WORK, they expect you to act on it. Talk that has nothing to do with any of it, or words to somebody else in the room: NOTHING. One of the two words, no answer.)";
const SOON_MS = 120_000, ADDS_MS = 6000;

/** Words that no rule takes as meant for Jarvis, said soon after a task was done ("And Dad says he'll take me out for a practice drive on Sunday at
 *  two", 27 Dec 2026: left out while the week was being planned): the one who talks decides. */
export async function addsToIt(runs, run, words, now = Date.now()) {
  if (!runs.talker || !run?.result || run.instant || runs.room?.some || TO_OTHERS.test(words) || plainText(words).split(" ").length < 4) return false;
  if (now - (runs.talkedAt ?? 0) > SOON_MS) return false;
  let late; // the app asks again after ten seconds, and every "no" counts as people talking: so no waiting beyond six
  const slow = new Promise((ok) => { late = setTimeout(ok, ADDS_MS, null); late.unref?.(); });
  return /^WORK\b/.test((await Promise.race([slow, runs.talker.ask(words + AFTER, record(run, { before: (runs.memory?.load?.() ?? []).slice(-EARLIER) })).catch(() => null)]).finally(() => clearTimeout(late))) ?? "");
}

/** Words said while `run` works: the answer to them, "" when they were nothing for Jarvis, or null when they are for the task. */
export async function answerTo(runs, run, words) {
  const doubted = !!runs.doubted && runs.doubted === plainText(words);
  runs.doubted = null;
  if (!runs.talker) return null;
  if (doubted) { const a = await put(runs, run, words, true); return !a || /^NOTHING\b/.test(a) ? "" : /^WORK\b/.test(a) ? null : a; }
  if (sort(words) === "change") return null;
  const a = runs.ahead;
  runs.ahead = null;
  const answer = (a?.run === run && a.key === plainText(words) ? await a.answer : null) ?? await put(runs, run, words);
  if (!answer || /^WORK\b/.test(answer)) return null;
  return /^NOTHING\b/.test(answer) ? "" : answer;
}

/** A quick plan that only says something, a sum or the time: it needs no turn on the screen. */
export const onlySays = (plan) => !!plan && plan.rounds.flat().every((c) => c.name === "calculate");

/** Shows and speaks an answer beside the task at work (an `aside`: the task keeps its place, HUDModel+Events.swift); its next request is told of it. */
export function tellAside(runs, run, words, answer) {
  runs.publish({ type: "aside", run_id: run.id, text: answer, ...(inRound(runs.rt) && { beside: true }), question: words, t: Date.now() });
  if (run.thread) (run.thread.localNotes ??= []).push(`the user asked “${words}” during the task; Jarvis answered: ${answer}`);
  runs.rt?.log?.(`aside: ${words.length} chars answered beside the task`);
}
