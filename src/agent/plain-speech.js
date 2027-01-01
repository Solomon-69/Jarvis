// What a spoken request is once its wrapping is off. "What I want you to do is, I want you to open Safari" is "open Safari", and "Hey Java, it's
import { appNotPerson } from "./app-not-person.js"; import { darwinApps } from "./early-apps.js"; import { krillionName } from "./krillion-name.js";
// open Safari and I want you to go to Wikipedia" is "open Safari and go to Wikipedia". On 26 Dec 2026 nearly every request the person made came
// wrapped like that, missed the patterns that act at once (instant.js, live/) and waited 2 to 4 seconds for an AI instead. Only words that ask
// for nothing are taken off, and never inside words that are to be written, sent or looked up.
const NAME = "jarvis|jervis|jarvi|jarves|jarvus|javis|jarviss|jarvys|garvis|charvis|jarvas|java(?:['’]?s)?(?! ?script)|javas";
const CALLED = new RegExp(`^\\W*(?:(?:hey|hay|hi|hello|ok|okay|yo|oye|salut)\\W+)?(?:${NAME})\\b[\\s,.!]*`, "i");
const NOISE = /(^|[\s,])(?:u+m+|u+h+m*|e+r+m*|m+h*m+|hm+|a+h+|euh+)(?=$|[\s,.!?])[,.]?/gi;
const VERB = "open|close|quit|find|search|look|google|make|create|write|draft|add|put|move|rename|sort|tidy|clean|clear|copy|set|turn|switch|play|watch|pause|stop|start|launch|check|read|list|show|tell|give|download|install|scroll|click|press|tap|type|go|mute|unmute|minimi[sz]e|maximi[sz]e|resize|take|delete|remove|save|send|email|text|message|reply|get|bring|pull|hide|select|choose|zoom|reload|lower|raise|log|sign|model|build|draw|use|fill|shut|exit|full";
/** What a request goes on with. Only in front of that is something like the name taken off: "he drives a truck" stays. */
const REQUEST = `(?=[\\s,.!]*(?:${VERB}|please|can|could|would|will|i|i['’]d|we|let|let['’]s|what|what['’]s|who|when|where|why|how|which|bring|pull|hide|fill|arrange|translate|remind|call|next|back|again|yes|no|stop|resume|continue|undo|zoom|print|share|lock|reply|answer|calculate|then|so|um|uh)\\b)`;
// "Hey Jarvis" at the start of a take, as the recogniser hears it with an accent: "He drives a s open…".
const MISHEARD = new RegExp(`^\\W*(?:he|hey|a|hi|the|she)\\s+(?:drives?|drive is|charvis|jar ?vis|jar ?vice|service|travis)\\b(?:\\s+(?:a|an|us|as|is|it))?(?:\\s+s\\b)?[\\s,.!]*${REQUEST}`, "i");
/** The name again, through a loudspeaker or a noisy room: "Page Arvis. Open notes", "Page rivers. Put…", "Hey John, open…". */
const NOT_NAME = `${VERB}|save|give|remove|review|rewrite|serve|reverse|drive|drives|hover|cover|are|ever\\w*|air\\w*|area|arrive|about|above|over\\w*|of|off|or|our|your|if|even|never|very|have|how|however|try|draw|browse|save\\w*|every\\w*|server|service|different|before|river|rib\\w*|habit`;
const FAR = new RegExp(`^\\W*(?:(?:page|paige|pay|hate|day|they|hey|hay|hei|he|hi)[\\s,-]*(?!(?:${NOT_NAME})\\b)(?:(?:j|g|ch|dr|r|h|tr|s|cl)?[aeiouy]+r?[vwrfb]\\w{0,7}|jar\\w*|java\\w*|john|joe|george))\\b[\\s,.!]*${REQUEST}`, "i");
const HEADS = [
  /^(?:so|well|alright|all right|okay|ok|yeah|yes|yep|basically|actually|please|just|and|then|also|oh|hey|hi)\b[\s,.]+/i,
  /^come,\s+/i, // "um", heard wrong
  /^(?:right|now|look|listen|next|first|after that)(?:\s*[,.]\s*|\s+(?=(?:i|you|can|could|would|please|just|let|what)\b))/i, // "next song" and "look up" are requests
  /^(?:all )?(?:what|the (?:first )?thing(?: that)?)\s+(?:i(?:['’]d| would)? (?:really )?(?:want|like|need|wanted|needed)|you(?:['’]re going to| should| have to| can| need to)?)\s+(?:you )?(?:to )?(?:do )?(?:now |next |first |here |for me )*(?:is|was)\b[\s,:]*(?:to\s+|that\s+|for you to\s+)?/i,
  /^i(?:['’]d| would| just| really|['’]ll| will)*\s+(?:want|wanted|need|needed|like|love)\s+(?:for\s+)?(?:you|jarvis)\s+(?:to\s+)?(?:please\s+|just\s+)*/i,
  /^i(?:['’]d| would| just| really)*\s+(?:want|wanted|need|needed|like)\s+to\s+(?!know|be|ask|say|tell|talk|thank)/i,
  /^(?:can|could|would|will|may)\s+(?:you|we|i)\s+(?:please\s+|just\s+|maybe\s+|quickly\s+|also\s+|then\s+|now\s+|possibly\s+)*/i,
  /^(?:would you mind|do you mind|are you able to|i was wondering if you could|is it possible (?:for you )?to|do me a favou?r and|be so kind (?:and|as to)|go ahead and|try (?:to|and)|make sure (?:that )?(?:you|to)|you (?:can|should|need to|have to|must|could)|let['’]?s|let us|i (?:said|mean|meant)(?: that)?)\s+(?:please\s+|just\s+)*/i,
  new RegExp(`^(?:it['’]?s|is|to|you|a|us)\\s+(?=(?:${VERB})\\b)`, "i"),
];
/** "Pull up my calendar" is "open calendar". */
const MINE = /(^|[.,;]\s*|\b(?:and|then)\s+)open my (?=(?:calendar|notes?|photos|settings|reminders|messages|music|contacts|maps|e?-?mails?|inbox)\b)/gi;
const PULL = /(^|[.,;]\s*|\b(?:and|then)\s+)(?:pull|bring) up (?:my |the )?(?=[\p{L}])/giu;
/** From here on the words belong to what is written, sent or said to somebody: nothing after it is touched. */
const DICTATES = /\b(?:note|saying|says|that says|write|type|remind|reminder|message|email|mail|text|tweet|post|reply|send|tell (?!me)|draft|called|named)\b/i;

/** The name called once more behind the request: "open a new tab. Hey Jabas". */
const TAIL = /(?<=\S)[.!?,;]\s*(?:page|paige|hey|hay|hei)[\s,-]*(?:(?:j|g|ch|dr)?[aeiouy]+r?[vwbg]\w{0,7}|jar\w*|java\w*)\W*$/i;

function head(s) {
  let t = s.replace(/^[\s,.;:!?…]+/, "");
  for (let i = 0; i < 10; i++) { const was = t; for (const re of HEADS) t = t.replace(re, ""); if (t === was) break; }
  return t;
}

/** `text` without its wrapping, at its start and after each "and". The same words when nothing is left over, so a start ("I want you to") stays one. */
export function plainSpeech(text) {
  const all = String(text ?? "").replace(/\bput(?=notes and\b)/gi, "put "); // "Putnotes and Safari side by side"
  if (!/[a-z]/i.test(all)) return all;
  const cut = DICTATES.exec(all), upTo = cut ? cut.index : all.length;
  let s = all.slice(0, upTo).replace(NOISE, "$1").replace(/\s+,/g, ",").replace(/\s{2,}/g, " ");
  if (!cut) s = s.replace(TAIL, "");
  const rest = all.slice(upTo);
  for (let i = 0; i < 2; i++) s = head(s.replace(MISHEARD, "").replace(FAR, "").replace(CALLED, ""));
  // "… and I want you to go to Wikipedia", "… Safari. And then can you play a game".
  s = s.replace(/((?:[,.;!?]\s*|\s)(?:(?:and then|and|then|also)\s+)+)([^]*?)(?=$|(?:[,.;!?]\s*|\s)(?:and|then)\s)/gi, (m, join, words) => { const h = head(words); return h ? `${join}${h}` : m; });
  s = s.replace(PULL, "$1open ").replace(MINE, "$1open ").replace(/\bopen (?:e-?mails?|inbox)\b/gi, "open Mail");
  const out = `${s}${rest}`.replace(/\s{2,}/g, " ").trim();
  return out && /\p{L}/u.test(out) ? out : all.trim();
}

// Names of apps as they are heard. "Clouding Chrome" was "Claude and Chrome".
const HEARD = [
  // The Dock, heard as a document: a document does not show by itself or all the time.
  [/\b(hide|show|keep) the docs?(?= (?:all the time|always|automatically|by itself|again|on (?:the|my) screen|at all times)\b)/gi, "$1 the Dock"],[/\b((?:play|open|start|on|to|launch) (?:a game of |some )?)(?:(?:geo|gio|gia|jeo|jio|jia|deo)[ -]?[gdk]|g[ -]?g)[aeiou]{1,2}(?:ss?|z)(?:er|a|ah|or|r)s?\b/gi, "$1GeoGuessr"], [/^(\W*)footnotes (?=(?:and|to the|on the|next to|beside)\b)/i, "$1put Notes "], [/^(\W*)opens? (?:fari|far e|safar)\b/i, "$1open Safari"], [/^(\W*)open (?:my |the )?(?:e-?mails?|inbox)(?=\W*$)/i, "$1open Mail"], [/^(\W*)high (?=\p{L})/iu, "$1hide "], [/^(\W*)quick (?=(?!question|one|note|look|search|thing|add|reminder|check|sum|math|timer|time|access|action)\p{L}+(?: \p{L}+)?\W*$)/iu, "$1quit "], [/\bcloud(?:e|ing|y)? code\b/gi, "Claude"], [/\bclaude code\b/gi, "Claude"], [/\bclouding (?=\p{L})/giu, "Claude and "], [/(?<!\b(?:search|look|google|find|about|for)\b.*)\b(?:cloud|clod|claud|clawed|clouds|clode)\b(?=\W*$|[,.;]| (?:and|app|next|beside|besides|side|on|at|in|to|please|window|windows|full|fill|left|right|half|is|now|then)\b)/gi, "Claude"], [/\bg[ei]o[ -]?g(?:ue|e|a|u)(?:s+|z+)(?:e?r|ers|es|or|ing|t)?\b/gi, "GeoGuessr"], [/\b(open|play|start|go) (?:to |on )?(?:your|the|you|a) guess?ers?\b/gi, "$1 GeoGuessr"], [/\b(except|but|open|show|hide|minimi[sz]e|close|to|with) (?:claws|clause|clods|clauds|claw)\b(?=\W*$|[,.;]| (?:and|then|app|please)\b)/gi, "$1 Claude"], [/\bon ?shape\b/gi, "Onshape"], [/\bnumber(?= app\b)/gi, "Numbers"]];
/** The own name in the middle of a sentence, also in a title: "call it Java's test bicycle" (26 Dec 2026) was "Jarvis Test bicycle". */
const ownName = (t) => (/\b(?:code|coding|program\w*|script|class|compiler|coffee|island|version|developer|indonesia\w*|software)\b/i.test(t) ? t : t.replace(/\bJava's(?= \p{L})/gu, "Jarvis")).replace(/\b(?:Jargus|Chargus|Jabas|Jarvus|Jarviss?es|Jervis|Jivus|Jivis|Jervus|Jarbis|Javus|Jarvez|Jarvice|Charvis)\b(?= \p{L})/gu, "Jarvis");
let known = null;
const apps = () => (known ??= process.platform === "darwin" ? darwinApps() : () => null);
export const heardNames = (text) => {
  const all = ownName(String(text)), cut = DICTATES.exec(all)?.index ?? all.length; // never inside what is written, sent or said
  return appNotPerson(krillionName(HEARD.reduce((s, [re, to]) => s.replace(re, to), all.slice(0, cut))) + all.slice(cut), apps());
};
