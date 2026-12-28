// "Open Safari and play GeoGuessr" was heard as "phone Asaf and play GeoGuessr", and Jarvis opened Contacts and Phone and looked for Asaf (Solomon,
// 28 Dec 2026). A name after "phone", "call" or "ring" is an app when it is the name of one, or the whole of it sounds like "open <app>", AND the rest of
// the sentence is something one does in an app. "Phone Asaf" alone, or "call Mum and tell her …", stays a call.
const COMMON = ["Safari", "Google Chrome", "Chrome", "Firefox", "Notes", "Maps", "Music", "Mail", "Messages", "Photos", "Calendar", "Reminders", "Calculator", "Spotify", "TextEdit", "Finder", "Pages", "Numbers", "Keynote", "Preview", "Terminal", "Discord", "WhatsApp", "Slack", "Word", "Excel", "Netflix", "Podcasts", "Books"];
const LEAD = /^((?:hey |ok |okay )?(?:please |can you |could you )?)(phone|call|ring|fone|open|opened|up and)\s+(?:up\s+)?(?:a |an |the )?([\p{L}'’]+(?:\s+[\p{L}'’]+)?)\s*(,?\s*(?:and|then|to)\b.*)$/iu;
/** What one does with an app or a page, not with a person on the line. */
const COMPUTER = /^,?\s*(?:and then|and|then|to)\s+(?:please\s+)?(?:play|search|look (?:up|for)|google|go (?:to|on)|open|find|watch|write|type|show|click|scroll|start|make|create|download|check|read|put|visit|load)\b(?!\s+(?:him|her|them)\b)/i;
const PERSON = /\b(?:tell|ask|invite|say (?:hi|hello)|him|her|them|voicemail|speaker(?:phone)?|video call|facetime)\b/i;

/** The sounds that count: no vowels, and those a microphone mixes up as one. */
export const bones = (s) => String(s).toLowerCase().normalize("NFD").replace(/ph|[fvpb]/g, "P").replace(/ck|q|[kcg]/g, "K").replace(/[sz]|sh/g, "S").replace(/[td]/g, "T").replace(/[^A-Zlmnrjx]/g, "").replace(/(.)\1+/g, "$1");
const low = (s) => String(s).toLowerCase();
const apart = (a, b) => { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; };

/** The sentence with the app in place of the person, or as it was. `find(name)`: an installed app of that name, or null. */
export function appNotPerson(text, find) {
  const m = LEAD.exec(String(text));
  if (!m || !COMPUTER.test(m[4]) || PERSON.test(m[4])) return text;
  const [, please, verb, name, rest] = m, opens = /^open/i.test(verb);
  const exact = find(name) ?? null;
  if (exact) return opens ? text : `${please}open ${exact} ${rest.trim()}`;
  const heard = bones(`${opens ? "open" : verb} ${name}`);
  const near = COMMON.filter((a) => find(a)).map((a) => ({ a, d: apart(heard, bones(`open ${a}`)), n: bones(`open ${a}`).length, w: apart(low(name), low(a)) })).filter((x) => x.n >= 4 && x.d <= (x.n >= 5 ? 1 : 0)).sort((x, y) => x.d - y.d || x.w - y.w);
  return near.length && (near.length === 1 || near[0].d < near[1].d || near[0].w < near[1].w || near[0].a.includes(near[1].a) || near[1].a.includes(near[0].a)) ? `${please}open ${near[0].a} ${rest.trim()}` : text;
}

/** Contacts, Phone and FaceTime are only for somebody who is to be called, written to or looked up. */
const CALLS = /^(?:contacts|phone|facetime|com\.apple\.(?:addressbook|facetime|mobilephone|telephonyutilities.*))$/i;
const ABOUT_PEOPLE = /\b(?:phone|call(?:s|ed|ing)?|ring|dial|facetime|contacts?|number|address(?: ?book)?|birthday|text|message|email|mail|write to|voicemail|appel\w*|t[ée]l[ée]phon\w*|llama\w*|person|friend)\b/i;
export const callsUnasked = (app, words) => CALLS.test(String(app ?? "").trim()) && !!String(words ?? "").trim() && !ABOUT_PEOPLE.test(words);
