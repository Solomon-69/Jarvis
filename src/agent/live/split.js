// A sentence as it is being spoken, cut into the things it asks for: "Open Safari, go to YouTube, search for piano music and play the
// first one" is four. A part is over as soon as the next one has begun with a word that asks for something. Words that are dictated or
// looked up ("make a note saying buy milk and call mum") are never cut. "No wait, Notes instead" puts right the part before it.
import { listed } from "../settled.js";
import { onlyWhere } from "../only-where.js";

const JOINS = new Set("and then also et puis ensuite y luego und dann".split(" "));
const POLITE = new Set("please just now can could you me also then hey jarvis ok okay so um uh well alright i want to would like let's".split(" "));
const VERBS = new Set(("open close quit find search look google make create write draft add put move rename sort tidy clean copy set turn switch play watch pause stop start launch check read list count compare "
  + "summarise summarize translate book remind tell show give download scroll click press tap type go mute unmute minimise minimize maximise maximize resize take work calculate delete remove trash save send email "
  + "text message reply buy order pay post publish visit bring select choose pick zoom reload refresh reopen restore undo redo shut print export duplicate hide lower raise increase decrease what's what "
  + "ouvre ferme cherche trouve mets crée écris ajoute supprime déplace renomme range copie lis montre dis lance arrête baisse augmente va joue "
  + "abre cierra busca encuentra pon crea escribe añade borra mueve copia lee muestra dime sube baja öffne schließe suche finde erstelle schreibe spiele zeige").split(" "));
const DICTATION = /\b(?:note|saying|says|that says|write|type|remind|reminder|message|email|mail|text|tweet|post|reply|send|tell (?!me)|draft|called|named|how to|écris|dis à|rappelle|escribe|recuérdame|schreibe)\b/i;
const HANGING = new Set("and or but so then the a an my your his her their our this that these those to for of with in at by from into about as if when while because which who is are was be um uh like called named saying no wait actually can could please not all any some every".split(" "));
const TAKE_BACK = /[\s,.;]*\b(?:no,? (?:wait|weight|sorry)|(?:oh )?wai?t,? no|wait,? (?:not that|actually)|scratch that|never ?mind(?: that)?|cancel that|not that|(?<!\b(?:what|that|which) )(?:i mean|i meant)|sorry,? (?:i mean|no)|actually)\b[\s,.;:]*(?:i (?:mean|meant)\b[\s,]*)?/i;
// "Make it quieter. No, darker", "Open notes, no reminders": a "no" turns the words round only after a pause, and only when what follows can take
// the place of what was said before it (turn). The second kind, without a comma, only between two names to open.
const NO = /[,.;:!?…]\s+(?:(?:oh|uh|um|er)[\s,]+)?(?:no[,.]\s+|no\s+(?=\S+(?:\s+\S+){0,2}[.!?]*$))(?!(?:or|and|but|maybe|thanks|thank|problem|worries|need|idea|matter|rush|hurry|sound|ads|more|one)\b)/i;
const NAME_ONLY = /^(?:please )?(?:open(?: up)?|launch|show(?: me)?|go to|switch to)\s+(?!an?\b|new\b)\S+(?:\s+\S+){0,2}$/i, WITH_COMMA = /no[,.]\s+$/i, YES = /\b(?:yes|or|say|said|says)$/i;
// "No, darker I meant", "…, Notes I meant": said behind the words it belongs to, it is put before them.
const MEANT = /((?:^|[\s,.;])no,?\s+[^,.;!?]{1,40}?)[\s,]+(?:(?:is|that's|is that) what )?i (?:meant|mean)([.!?]*)$/i, MEANT_BARE = /([,.;]\s+)((?!(?:not|no|what|that|which|this)\b)[^\s,.;!?]+(?:\s(?!(?:what|that|which)\b)[^\s,.;!?]+){0,2})\s+(?:is what )?i meant([.!?]*)$/i;
const meant = (t) => t.replace(MEANT, "$1$2").replace(MEANT_BARE, "$1no wait $2$3");
const NUMBER = /\d+|\b(?:zero|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred)\b/i;
const VERB = /^((?:please )?(?:search (?:youtube |google |wikipedia |amazon )?for|look up|look for|go to|go on|turn (?:on|off|up|down)|switch to|play|open(?: up)?|launch|start|close|quit|visit|show(?: me)?|find|click(?: on)?|press|google|watch|make (?:it|this|that|them|the \S+(?: \S+)?(?=\s\S+$))))\s+/i;
const bare = (w) => String(w ?? "").toLowerCase().replace(/’/g, "'").replace(/^[,.;:!?…]+|[,.;:!?…]+$/g, "");
const words = (t) => String(t ?? "").trim().split(/\s+/).filter(Boolean);
const trim = (t) => String(t).replace(/^[\s,.;:!?…]+|[\s,;:.…]+$/g, "").trim();

/** Begins with a word that asks for something. */
export const asks = (t) => { const w = words(t).map(bare).find((x) => !POLITE.has(x) && !JOINS.has(x)); return VERBS.has(w); };
/** "And for my sister, look up …", "while you're at it, find out …": a few words for whom or when, then something to look up or to open. */
const LOOKS = new Set("look find search google check open show".split(" ")), LEAD = 5;
export const leadsTo = (t) => {
  const w = words(t).map(bare), i = w.findIndex((x) => !JOINS.has(x) && !POLITE.has(x)), start = w[i];
  if (!(start === "for" || (start === "as" && w[i + 1] === "for") || (start === "while" && w.slice(i, i + LEAD).join(" ").match(/^while (?:you|we)(?: ?a|')?re at it/)) || (start === "one" && /^(?:more|last)$/.test(w[i + 1] ?? "")))) return false;
  const k = w.findIndex((x, n) => n > i + 1 && n <= i + LEAD && LOOKS.has(x));
  return k > 0 && asks(w.slice(k).join(" "));
};
/** A whole sentence that asks for nothing, and the next one has begun: "This is a form for a flat. My answers are …". What it names can be looked at. */
export const tells = (t) => !asks(t) && /^(?:[^\s.!?]+\s+){5,}[^\s.!?]+[.!?]\s+\S+\s+\S/.test(String(t));
export const hangs = (t) => HANGING.has(bare(words(t).at(-1)));
export const dictates = (t) => DICTATION.test(t);

// The requests of a text without "no wait": every one but the last is over.
function cut(text) {
  const all = words(text), plain = all.map(bare), out = [];
  let from = 0;
  for (let i = 1; i < all.length; i++) {
    if (i - from < 2 && !/[,.!?]$/.test(all[i - 1])) continue;
    if (!JOINS.has(plain[i]) && !/[,.!?;]$/.test(all[i - 1])) continue;
    let n = i;
    while (n < all.length && (JOINS.has(plain[n]) || (n > i && POLITE.has(plain[n])) || (n === i && POLITE.has(plain[n]) && plain[n] !== "you" && plain[n] !== "me"))) n++;
    if (n >= all.length || !VERBS.has(plain[n]) || JOINS.has(plain[n + 1])) continue;
    const part = trim(all.slice(from, i).join(" "));
    if (plain.slice(from, i).every((w) => POLITE.has(w))) { from = i; continue; } // "Hey Jarvis, open…"
    if (dictates(part) || onlyWhere(part.split(/[:.](?=\s|$)/)[0]) || !asks(part) || (hangs(part) && !/\b(?:on|off|up|down)$/i.test(part))) break; // it goes on to the end
    out.push(part);
    from = n; i = n;
  }
  const last = all.slice(from).join(" ");
  if (trim(last)) out.push(last.trim());
  return out;
}

// "No wait, Notes instead" after "open Safari": "open Notes". Words that ask for something themselves stand alone.
function corrected(was, now) {
  const t = trim(now).replace(/[\s,]+(?:instead|rather)\b/i, "").replace(/^(?:not \S+,? (?:but )?)/i, "").replace(/^(?:just|only)\s+/i, "").replace(/\s+i$/i, "").trim();
  if (!t || hangs(t)) return null;
  if (asks(t)) return t;
  const num = /^(?:to )?(\d+|zero|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred)\b/i.exec(t);
  if (num && /\d+|\b(?:zero|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred)\b/i.test(was)) return was.replace(/(?:\d+|\b(?:zero|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred)\b)(?!.*\d)/i, num[1]) + t.slice(num[0].length);
  const verb = VERB.exec(trim(was));
  // "Search for lemon cake on YouTube, actually, carrot cake": still on YouTube.
  const where = /\s(?:on|in)\s+(?:youtube|google|wikipedia|github|amazon|reddit|maps|safari|notes)$/i, tail = where.test(t) ? "" : where.exec(trim(was))?.[0] ?? "";
  const all = t.replace(/^(?:for|to|on)\s+/i, ""), first = trim(cut(`find ${all}`)[0] ?? "").replace(/^find /, "");
  return verb ? `${verb[1]} ${first}${tail}${all.slice(first.length)}` : t;
}

/** Where the words are turned round, and by how many letters: as a match of TAKE_BACK, or null. */
function turn(rest, lost) {
  const plain = TAKE_BACK.exec(rest), no = NO.exec(rest);
  if (!no || (plain && plain.index <= no.index)) return plain;
  const before = trim(rest.slice(0, no.index)), after = trim(rest.slice(no.index + no[0].length)), was = trim(cut(before).at(-1) ?? lost ?? "");
  if (!was || !after || dictates(was) || YES.test(before) || (!WITH_COMMA.test(no[0]) && !NAME_ONLY.test(was))) return plain;
  const fits = asks(after) || VERB.test(was) || (NUMBER.test(was) && NUMBER.test(words(after)[0]));
  return fits ? no : plain;
}

/** { parts: [{ text, over }], back }: `back` says that the last part was taken back and nothing has come in its place yet. */
export function parts(text) {
  let rest = meant(listed(text).trim()), done = [], back = false;
  for (let guard = 0; guard < 6; guard++) {
    const m = turn(rest, done.lost);
    const before = m ? rest.slice(0, m.index) : rest;
    if (!m || (!trim(before) && !done.length)) { // nothing to take back: "Actually, open Notes"
      if (m) { rest = rest.slice(m.index + m[0].length); continue; }
      const put = back && trim(rest) ? corrected(done.lost, rest) : rest;
      if (back && trim(rest) && !put) return { parts: done.map((t) => ({ text: t, over: true })), back: true };
      const list = cut(put);
      const all = [...done, ...list];
      return { parts: all.map((t, i) => ({ text: trim(t), over: i < all.length - 1, ended: /[.!?]$/.test(t), lost: !!done.lost && plainText(t) === plainText(done.lost) })), back: back && !list.length };
    }
    const list = trim(before) ? cut(back ? corrected(done.lost, before) ?? before : before) : [];
    const all = [...done, ...list], lost = trim(all.pop() ?? done.lost ?? "");
    done = Object.assign(all, { lost });
    back = true;
    rest = rest.slice(m.index + m[0].length);
  }
  return { parts: done.map((t) => ({ text: trim(t), over: true })), back };
}

/** The same request, whatever the recogniser made of commas and capitals. */
export const same = (a, b) => words(a).map(bare).join(" ") === words(b).map(bare).join(" ");
export const plainText = (t) => words(t).map(bare).filter(Boolean).join(" ");

const apart = (a, b) => { let row = [...b, ""].map((_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; };
const alike = (a, b) => a === b || (Math.min(a.length, b.length) > 3 && !/\d/.test(a + b) && apart(a, b) <= Math.max(a.length, b.length) * 0.4);
/** What `now` adds to `had` when it begins with the same words, or other spellings of them ("Pyeongshan", "Pyeongsheng"); null when it says something else. */
export function goesOn(had, now) {
  const a = words(had).map(bare), all = words(now), b = all.map(bare);
  return b.length < a.length || a.some((w, i) => !alike(w, b[i])) ? null : all.slice(a.length).join(" ");
}
