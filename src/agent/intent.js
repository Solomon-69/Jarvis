// Is a voice take meant for the agent? The HUD's voice mode stays on until the user stops it, so the
// microphone also hears talk with other people, thinking aloud and filler words. Each take is checked
// here before it becomes a run or a steer. Pure interjections are dropped without a model call; the
// rest goes to a small model call that sees the task in progress and the agent's last reply, so a
// short answer to the agent ("按等号", "yes, send it") still counts. Any failure (no model, a
// timeout, an unreadable answer) counts the take as an instruction: losing a command is worse than
// running one the user can stop.
// With `rewrite`, the same call also returns the take cleaned up for the agent ("text"): recognition
// errors fixed against the user's vocabulary, punctuation added, fillers and false starts dropped. One
// call does both, so on-device speech recognition plus this rewrite costs no extra round trip.
// A pause can cut one spoken instruction in two; judged alone, the first part may look like thinking
// aloud and be left out. A left-out take is held for a moment (HeldTake) and shown with the next one
// ("before"): when the model says the new take continues it ("joins"), the two are sent as one.

import { onceMore } from "../rules/again.js";
import { onlyWhere } from "./only-where.js";
import { sends } from "./live/weighty.js";
import { noteAsk, swapAsk } from "./clarify.js";

export const INTENT_PROMPT = `You sit between an always-on microphone and an agent that operates the user's Mac.
Decide whether the user's latest utterance is meant for the agent.

It is meant for the agent (instruction: true) when it asks the agent to do, change, stop or answer something:
a task, a correction, a follow-up, a reply to a question the agent asked, or a question to the agent.
Short replies count when they answer the agent's last message (e.g. "按等号", "好的，发吧", "yes", "the second one").
A request to operate the Mac or an app (open, click, type, calculate, search, write, send, close...) is always meant
for the agent, whatever the earlier conversation was about.
A request about something the user points at on the screen ("I want this effect in our product", "把这个发给…",
"这里改成蓝色") is meant for the agent: Jarvis keeps a shot of where they point.

It is not meant for the agent (instruction: false) when it is talk with another person, a phone call, thinking
aloud, a song or video playing, filler words, or words that make no sense as a request.
When unsure, answer true: a missed request is worse than one the user can stop.`;

const VERDICT_FORMAT = `

Answer with exactly one JSON object and nothing else: {"instruction": true or false, "reason": "<a few words>"}`;

export const REWRITE_PROMPT = `

Also rewrite the utterance into the clean text the agent should receive, in "text". It came from on-device
speech recognition, so it may contain misheard words: fix words that sound like a term in the user's
vocabulary (use the vocabulary's exact spelling) and homophones that do not fit the request (检查日子 → 检查日志,
"open sky dive" → Jarvis when it is in the vocabulary), add punctuation, drop filler words, and when the user
corrects themselves keep only the corrected version. Keep the user's language, meaning and wording otherwise:
never add details, answer the request or translate it. When nothing needs fixing, return it unchanged.
Only when the utterance, as heard, could really mean two different things to act on (a heard word that may be an
app or site name or a different, common word, e.g. "打开 term 后台": the Temu seller center or a terminal), add
"ask": one short question in the user's language naming both meanings. Leave "ask" out whenever one meaning is clear.

Answer with exactly one JSON object and nothing else, keys in this order:
{"instruction": true or false, "reason": "<a few words>", "text": "<the rewritten utterance>", "ask"?: "<question>"}`;

export const JOIN_PROMPT = `

The user said this a moment before, and it was judged not meant for the agent on its own. Speech is cut at
pauses, so the latest utterance may continue it. If it does, judge the two together and add "joins": true
(with a "text", rewrite the whole joined sentence); otherwise add "joins": false.`;

const FILLER = /^(?:[嗯唔啊呃额哦噢喔哈呵诶欸哎唉嘿哼]|um+|uh+|hm+|mm+|ah+|oh+|er+|erm|huh|hmm+)$/i;
const TIMEOUT_MS = 8000;

/** Strips punctuation and spaces; what is left of a filler-only take is a run of interjections. */
export function isFiller(text) {
  const words = String(text).toLowerCase().split(/[\s\p{P}\p{S}]+/u).filter(Boolean);
  if (!words.length) return true;
  return words.every((w) => FILLER.test(w) || [...w].every((c) => FILLER.test(c)));
}

const LEAD = /^(?:(?:so|ok(?:ay)?|right|now|well|hey|hi|um+|uh+|er+|and|also|then|actually|jarvis|please|just|like|alright|listen)[\s,.]+)*/i;
const ASKS = new RegExp("^(?:(?:can|could|would|will) you\\b|i(?:'d| would)? (?:need|want|like) (?:you )?to\\b|(?:let's|go(?: ahead)?(?: and)?|help me|tell me|show me|give me|remind me|get me)\\b" +
  "|(?:open|close|quit|find|search|look (?:up|for|through|at)|make|create|write|draft|add|put|move|rename|sort|tidy|clean|copy|set|turn|switch|play|pause|stop|start|check|read|list|count|compare|summari[sz]e|" +
  "translate|book|schedule|cancel|delete|remove|save|send|reply|take|click|press|type|go to|scroll|download|fill|pull|grab|change|update|convert|merge|split|print)\\s+\\S+" +
  "|(?:what|what's|what've|when|when's|where|where's|which|who|how (?:many|much|long)|do i|am i|is there|are there|have i)\\b.*\\b(?:my|mine|i|i've|me|calendar|notes?|files?|folder|desktop|downloads|screen|mac)\\b)", "i");

// "my desktop's a mess, take all the screenshots…": the asking comes later in a longer take.
const ASKS_LATER = /\b(?:(?:tell|remind|show|give) me|(?:can|could) you|go through|(?:put|stick|add|move|take|save|turn|set) (?:it|them|that|those|all|the|everything))\b/i;

/** A take that plainly asks for something ("um, find my notes about…"): it needs no model to say so, which saves a round before the task. */
export function plainRequest(text) {
  const s = String(text ?? "").replace(/’/g, "'").replace(LEAD, "");
  const n = s.split(/\s+/).length;
  return (n >= 3 && ASKS.test(s)) || (n >= 2 && ON_A_MAC.test(s)) || (n >= 8 && ASKS_LATER.test(s));
}
// What is said to a computer and hardly to a person: "Refresh this page" was heard and left out (e19, 27 Dec 2026). "Shut the door" is said in a room.
const SHOWN = "(?:tabs?|pages?|apps?|browser|song|track|video|volume|sound|brightness|mac|computer|dock|files?|folders?|text|title)", OVER = "\\W*(?:$|please\\b|now\\b|again\\b|for me\\b|and\\b|then\\b)";
const THAT_ONE = `(?:(?:it|this|that|all|everything)|(?:the|my|this|that|these|those|all) (?:\\S+ ){0,3}(?:windows?|${SHOWN}))${OVER}`;
const ON_A_MAC = new RegExp(`^(?:(?:refresh|reload|reopen|minimi[sz]e|maximi[sz]e|unmute|mute|undo|redo|paste|unpause|duplicate|export|highlight|launch|screenshot) ${THAT_ONE}|zoom (?:in|out)\\b|(?:shut|load|restart|skip|replace|restore|enlarge|shrink|lower|raise) (?:\\S+ ){0,3}${SHOWN}${OVER}|hide (?:\\S+ ){0,3}(?:windows?|${SHOWN})${OVER})`, "i");


// The same for the other languages this app listens in without being told (French, Spanish), accents left out.
const PLEASE = /^(?:(?:alors|bon|ok|euh+|et|puis|ensuite|maintenant|s'il te plait|s'il vous plait|jarvis|por favor|ahora|bueno|pues|y|luego)[\s,.]+)*/;
const ASKS_ELSEWHERE = new RegExp("^(?:(?:est-ce que )?tu peux\\b|peux[- ]tu\\b|pourrais[- ]tu\\b|je (?:veux|voudrais)\\b|puedes\\b|podrias\\b|quiero\\b|necesito\\b" +
  "|(?:ouvre|ferme|quitte|cherche|trouve|mets?|cree|fais|ecris|ajoute|supprime|deplace|renomme|range|copie|envoie|lis|montre|dis|ouvrir|lance|arrete|baisse|monte|augmente|active|desactive|clique|tape|calcule|compte|compare|resume|traduis|prends)(?:-(?:moi|le|la|les))?\\s+\\S+" +
  "|(?:abre|cierra|busca|encuentra|pon|crea|haz|escribe|anade|borra|mueve|copia|envia|lee|muestra|dime|sube|baja|activa|desactiva|calcula|cuenta|compara|resume|traduce)(?:me)?\\s+\\S+)");
export function plainRequestElsewhere(text) {
  const s = String(text ?? "").toLowerCase().replace(/’/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(PLEASE, "");
  return s.split(/\s+/).length >= 2 && ASKS_ELSEWHERE.test(s);
}

// A question in the middle of a conversation is for the app; one about "he", "she" or "we" is people talking.
const QUESTION = /^\W*(?:(?:and|so|ok(?:ay)?|et|y)[\s,]+)?(?:(?:on|in|at|by|for|from|to|until|since|with) (?=(?:what|which|whose|who|how)\b))?(?:open|close|what(?:'s|’s)?|who(?:'s|’s)?|when|where(?:'s|’s)?|which|how|why|quel(?:le)?s?|qui|quand|combien|comment|pourquoi|qu'est-ce|que|qué|quién|cuándo|cuánto|cómo|dónde)\s+(?!.*\b(?:he|she|we|they|him|her|did you)\b)\S+/i;
const SHORT_REPLY = /^\W*(?:yes|yeah|yep|no|nope|ok(?:ay)?|sure|do it|go on|go ahead|both|all of them|(?:the )?(?:first|second|third|last|other)(?: one)?|oui|non|d'accord|vas-y|si|vale)\b/i;
const CORRECTS = /^\W*(?:no\b|not (?:that|the|this)\b|actually\b|wait\b|instead\b|i meant?\b|sorry\b|also\b|and (?:then|also)\b|undo\b|again\b|never ?mind\b|non\b|plutot\b|en fait\b)/i;
/** Words that put right what was just asked ("no, the other one"). */
export const corrects = (text) => CORRECTS.test(String(text ?? ""));

/**
 * A take after the first one of a conversation, with no model to judge it: the microphone also hears talk that is meant for somebody
 * else, so only words that ask for something, answer the question just asked or correct the task in progress go through.
 */
// "Oh, I counted wrong, there were 24 jars, not 18" (left out, 27 Dec 2026): what was asked for rests on a mistake. It gives no order, and means one.
const MISTAKEN = /\b(?:(?:counted|said|told you|got|had|wrote|heard|read) (?:it |that |this |them )?wrong(?:ly)?|my mistake|(?:made|was) a mistake|i was wrong|that(?:'s| is| was) (?:wrong|not right)|i mixed (?:it|that|them|those|the \w+) up)\b|\b(?:is|are|was|were|it's|there's|i have|we have|i've got|we've got)\b[^.?!]{1,60}, not (?:the |a |an )?[\p{L}\p{N}' -]{2,24}[.!]?$/iu;
const ONCE_MORE_MS = 60_000;
export function plainlyMeant(text, { running, lastAnswer, sinceLast = Infinity } = {}) {
  if (plainRequest(text) || plainRequestElsewhere(text)) return true;
  const n = String(text).trim().split(/\s+/).length;
  if (/\?\s*$/.test(lastAnswer ?? "") && n <= 12) return true;
  if (n >= 2 && n <= 16 && QUESTION.test(text)) return true;
  if (running && CORRECTS.test(text) && n >= 2) return true;
  if (lastAnswer && sinceLast < ONCE_MORE_MS && onceMore(text)) return true; // "Again." after a game, without the name
  if ((running || lastAnswer) && MISTAKEN.test(text) && !TO_OTHERS.test(text)) return true;
  if (SO_DO.test(text) && !forSomebody(text)) return true; // "my uncle can't have cow's milk, so please add pecorino as well" (left out, 27 Dec 2026)
  return n <= 4 && SHORT_REPLY.test(text) && !!running;
}

// Said straight after the last words to the app ("the blue one, not the red one"): it goes on with them. The agent itself answers
// "nothing" when it held no request (delegate-verdict.js), so only talk that is plainly about or to other people is left out here.
const TO_OTHERS = /^\W*(?:(?:and|so|yeah|no|well|oh)[\s,]+)*(?:he|she|they|we|mum|mom|dad|il|elle|ils|elles|nous|on|él|ella|ellos)\b|\b(?:love you|see you|bye|good ?night|how are you|dinner'?s)\b/i;
// "He's already drawn Neptune, so leave that one out and put Mercury in instead" (left out, 27 Dec 2026): it is about somebody, and asks for something.
// Any verb may stand there ("so pick that up before you go out", left out as well), so what is listed is what begins no order.
const NO_ORDER = "i|we|he|she|they|it|you|one|that|this|these|those|there|here|the|an?|my|our|his|her|their|your|its|much|many|far|long|few|little|on|what|who|which|why|how|when|where|is|are|was|were|am|did|does|has|have|had|will|would|should|may|might|must|no|not|nobody|everybody|everyone|somebody|someone|some|all|both|only|now|today|tonight|tomorrow|yesterday|yeah|yes|yep|ok|okay|well|anyway|sorry|basically|actually|maybe|perhaps|probably|obviously|of|in|at|to|for|as|if|because|even|good|nice|bad|sad|cute|funny|tired|hungry|happy|glad|sure|very|really|just (?:the|a|i|we|he|she|they|it)|\\w+ing|\\w+ed|\\w+ly|mum|mom|dad|people|nothing|everything|something|can't|couldn't|won't|wouldn't|let's (?:eat|go home)";
export const SO_DO = new RegExp(`[,.;]\\s*(?:so|then)\\s+(?:please\\s+|can you\\s+|could you\\s+|just\\s+)?(?!(?:${NO_ORDER})\\b)[a-z]+\\s+\\S+`, "i");
// "She wants the photos, so send them to her" can be said to somebody in the room: what sends or deletes is judged by the one who talks (aside.js).
const forSomebody = (text) => TO_OTHERS.test(text) && sends(text);
export const GOES_ON_MS = 12_000;
export function goesOnTalking(text, { sinceLast = Infinity } = {}) {
  return sinceLast < GOES_ON_MS && String(text).trim().split(/\s+/).length >= 3 && (!TO_OTHERS.test(text) || (SO_DO.test(text) && !forSomebody(text)));
}

/** Joins two takes: a space between Latin ones, a comma between Chinese ones that have no punctuation. */
export function joinTakes(a, b) {
  const x = String(a).trim(), y = String(b).trim();
  if (!x || !y) return x + y;
  const end = x.at(-1);
  if (/[\p{P}]/u.test(end)) return /[\x00-\x7f]/.test(end) ? `${x} ${y}` : x + y;
  const latin = (c) => /[A-Za-z0-9]/.test(c);
  return latin(end) && latin(y[0]) ? `${x} ${y}` : `${x}，${y}`;
}

/** "Let's write a little note." announces something and does not say what yet: nobody begins with it while the voice goes on. A note about the question before
 * was written while "It's for my neighbour …" was being said (1 Jan 2027). The pause after it: VoicePause.announced in SpeechInput+Pause.swift, the same words. */
const ANNOUNCED = /^(?:(?:jarvis|hey|ok|okay|so|um|uh|and|now|please|well) )*(?:(?:let's|let us|i(?:'d| would)? (?:want|like|need)(?: you)? to|i(?:'m| am) going to|help me(?: to)?|we (?:need|have) to) (?:write|make|create|draft|compose|do|start|plan|prepare)|(?:(?:can|could|would) you |please )?(?:write|draft|compose))(?: me| us| up)* (?:a|an|another|some)(?: (?:little|short|quick|new|small|nice|friendly|proper))* (?:notes?|letter|message|e-?mail|mail|list|table|text|document|plan|invitation|card|speech|presentation|spreadsheet)$/;
const WHOM = /^\W*(?:it['’]s|it is|this is|that['’]s) (?:for|to) /i; // whom it is for is not yet what it says
export const announced = (text) => ANNOUNCED.test((String(text ?? "").split(/[.?!]+(?=\s|$)/).filter((x) => x.trim() && !WHOM.test(x)).at(-1) ?? "").toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}'-]+/gu, " ").trim());

/** Only the beginning of a request, and a breath after it: "can you?", "I want you to", "could you open the". A task was begun with these words alone and
 * asked back, while the request itself was said behind it and left out (M2, 27 Dec 2026). The next words belong to it: they count as said after the name. */
const BEGUN = /^\W*(?:(?:jarvis|hey|ok(?:ay)?|so|um+|uh+|and|please|now)\W+)*(?:(?:can|could|would|will) you(?: please| just| maybe| now)*|i(?:'d| would)? (?:want|need|like)(?: you)?(?: to)?|(?:can|could) you(?: please| just)? (?:do|open|find|make|show|put|get|play|look|go)(?: me| up)?(?: the| a| an| my| to))\W*$/i;
export const onlyBegun = (text) => { const t = String(text ?? "").replace(/’/g, "'"); return BEGUN.test(t) || onlyWhere(t); };

/** The last take left out, given to the next take once if that comes within `windowMs`. */
export class HeldTake {
  constructor(windowMs = 8000) { this.windowMs = windowMs; this.held = null; }
  hold(text, now = Date.now()) { this.held = { text: String(text).trim().slice(-300), at: now }; }
  take(now = Date.now()) {
    const h = this.held;
    this.held = null;
    return h && now - h.at <= this.windowMs ? h.text : null;
  }
}

/** Reads {"instruction": bool, "text"?: string} out of a model reply; null when the reply does not say. */
export function parseVerdict(reply) {
  const raw = String(reply);
  const block = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  try {
    const o = JSON.parse(block);
    if (typeof o?.instruction === "boolean") {
      const out = { instruction: o.instruction, reason: typeof o.reason === "string" ? o.reason : "" };
      if (typeof o.text === "string") out.text = o.text;
      if (typeof o.joins === "boolean") out.joins = o.joins;
      if (typeof o.ask === "string" && o.ask.trim()) out.ask = o.ask.trim();
      return out;
    }
  } catch { /* a truncated or chatty reply: fall back to the patterns below */ }
  const m = /"instruction"\s*:\s*(true|false)/i.exec(String(reply));
  if (!m) return null;
  const reason = /"reason"\s*:\s*"([^"]*)"/.exec(String(reply))?.[1] ?? "";
  return { instruction: m[1].toLowerCase() === "true", reason };
}

/**
 * `brain`: a ChatBrain (or a fake with the same turn()), or null when none can classify.
 * `context`: { running?: the instruction in progress, lastAnswer?: the agent's last reply,
 *   before?: a take left out a moment ago, which the new take may continue }.
 * `options`: { rewrite?: also return the cleaned-up take as `text`, vocabulary?: terms to spell right }.
 * Resolves { instruction, reason, by: "filler" | "model" | "fallback", text?, joined? }: text with rewrite,
 * and with joined (the take continues `before`) the whole joined instruction.
 */
export async function classifyIntent(brain, text, context = {}, options = {}) {
  const verdict = await classify(brain, text, context, options);
  const swap = options.rewrite && verdict.instruction !== false && !verdict.ask ? swapAsk(text, verdict.text, options.vocabulary) : null;
  if (swap) verdict.ask = swap;
  noteAsk(text, verdict); // clarify.js: the run of this take asks before it acts
  const { text: rewritten, joins, ...rest } = verdict;
  if (joins && rest.instruction && context.before) {
    const whole = joinTakes(context.before, text);
    return { ...rest, joined: true, text: options.rewrite ? acceptRewrite(whole, rewritten) : whole };
  }
  return options.rewrite ? { ...rest, text: acceptRewrite(text, rewritten) } : rest;
}

/** The rewrite when it is plausible, else the take as heard: a rewrite never loses or invents a command. */
export function acceptRewrite(heard, rewritten) {
  const original = String(heard ?? "").trim();
  const t = typeof rewritten === "string" ? rewritten.trim() : "";
  if (!t || t.length > original.length * 2 + 20) return original;
  return t;
}

async function classify(brain, text, context, options) {
  if (typeof text !== "string" || !text.trim()) return { instruction: false, reason: "empty", by: "filler" };
  if (isFiller(text)) return { instruction: false, reason: "filler words", by: "filler" };
  if (options.strict && plainRequestElsewhere(text)) return { instruction: true, reason: "plainly a request", by: "words" };
  if (!brain && options.strict && goesOnTalking(text, context)) return { instruction: true, reason: "goes on with what was said", by: "words" };
  if (!brain && options.strict) return plainlyMeant(text, context) ? { instruction: true, reason: "plainly meant", by: "words" } : { instruction: false, reason: "no request in it", by: "words" };
  if (!brain) return { instruction: true, reason: "no model to check with", by: "fallback" };
  const lines = [];
  if (context.running) lines.push(`Task in progress: ${String(context.running).slice(0, 300)}`);
  if (context.lastAnswer) lines.push(`The agent's last message to the user: ${String(context.lastAnswer).slice(0, 400)}`);
  const vocabulary = (options.vocabulary ?? []).filter((w) => typeof w === "string" && w.trim()).slice(0, 100);
  if (options.rewrite && vocabulary.length) lines.push(`The user's vocabulary: ${vocabulary.join(", ")}`);
  if (context.before) lines.push(`Said a moment before (left out on its own): ${String(context.before).slice(0, 300)}`);
  lines.push(`The user's latest utterance: ${text.trim().slice(0, 600)}`);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const out = await brain.turn({
      messages: [{ role: "system", content: INTENT_PROMPT + (context.before ? JOIN_PROMPT : "") + (options.rewrite ? REWRITE_PROMPT : VERDICT_FORMAT) },
        { role: "user", content: lines.join("\n") }],
      signal,
    });
    const verdict = parseVerdict(out.text);
    if (!verdict) return { instruction: true, reason: "unreadable verdict", by: "fallback" };
    return { ...verdict, by: "model" };
  } catch (e) {
    return { instruction: true, reason: `check failed: ${String(e?.message ?? e).slice(0, 80)}`, by: "fallback" };
  }
}
