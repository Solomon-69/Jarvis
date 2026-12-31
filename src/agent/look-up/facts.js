// Where a page says what was asked for: for "year opened" the sentence with "inaugurated on 17 November 1869". It gives back the page's own words and
// decides nothing: which figure is meant, and whether it is the right one, is for Claude. A fact that is not there is said to be missing.
import { passages } from "../../fast/passages.js";
import { boxed } from "./box.js";

const UNIT = String.raw`\d[\d\s.,\u00a0\u202f]*[\s\u00a0\u202f-]?(?:km|kilomet(?:re|er)s?|kilomètres?|m|met(?:re|er)s?|mètres?|cm|mm|ft|feet|miles?|mi|in(?:ches)?|au|light[- ]years?)\b`;
const YEAR = String.raw`\b(?:ad|bc) ?\d{1,4}\b|\b(?:1\d{3}|20\d\d|[1-9]\d{0,2} (?:bc|ad|bce|ce))\b|\b\d{1,2}(?:st|nd|rd|th) century`, COUNT = String.raw`\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fifteen|twenty)\b`;
const MONEY = String.raw`[€$£¥]\s?\d|\b(?:dkk|sek|nok|isk|huf|pln|czk|eur|gbp|usd|chf|kr\.?)\s?\d|\d[\d.,]*\s?(?:€|£|\$|¥|eur|euros?|usd|dollars?|gbp|pounds?|chf|yen|kr|dkk|sek|nok|isk|huf|ft|pln|zł|czk|kč|kroner|kronor|billion|million)\b|(?<!feel )\bfree\b(?! of charge\?)`;
/** [what is asked, words that say it, words that only hint at it, what has to stand there with it] */
const KINDS = [
  [/^(?!.*\bhours\b).*\b(?:closed|closing day|closing days|days? off)\b/, "closed|closes|closing day|closing days|fermé|every day|open daily", "monday|tuesday|wednesday|thursday|friday|holidays", String.raw`\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|\b(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?\b|every day|daily|holidays?|\d{1,2} (?:december|january|may)|(?:december|january|may) \d`],
  [/\b(?:opening|visiting|business) (?:hours|times)\b|\bwhen (?:is|are) .*\bopen\b|^hours$/, "hours|open|opens|closed|horaires|ouvert", "monday|mon|daily|sunday|every day|lundi|january|february|march|april|may|june|july|august|september|october|november|december|summer|winter|season", String.raw`(?<!\d\.?)\d{1,2}(?:[:.h]\d\d(?!\.?\d)|\s?[ap]\.?m)|\b\d{1,2}\s?[-–]\s?\d{1,2}\b(?![-–/.]\d)`],
  [/\b(?:duration|travel time|how long (?:does|do|will) .*\btakes?\b|how long .*\btakes)\b/, "takes|take|duration|lasts|travel time|journey time", "crossing|journey|trip", String.raw`\d+(?:[.,]\d+)?\s?(?:min|minutes?|h|hours?|days?|weeks?)\b`],
  [/\b(?:capacity|hold|seats?|seating)\b/, "capacity|hold|holds|seats|seating|seated", "spectators|visitors|people", String.raw`\d`],
  [/\b(?:population|inhabitants|people live)\b/, "population|inhabitants|residents|habitants", "people", String.raw`\d{1,3}(?:[.,\s\u00a0\u202f]\d{3})+|(?<![\d.,])\d{3,}(?![\d.,]*\d)|\d\s?(?:million|billion)|\b(?:one|two|three|four|five|six|seven|eight|nine|ten) (?:million|billion)`],
  [/\b(?:price|cost|costs|fee|fare|ticket|rent|how much)\b/, "price|cost|costs|fee|fare|admission|ticket|prix|tarif", "from|adult|night", MONEY],
  [/\b(?:open(?:ed|ing|s)?|inaugurat\w*)\b/, "opened|opening|inaugurated|inauguré|inaugurée|ouvert|ouverte|open to", "finished|completed|in service|mis en service|achevé|since", YEAR],
  [/\b(?:built|complet\w+|finished|construct\w+)\b/, "built|completed|construction|constructed|finished|construit|achevé", "opened|began", YEAR],
  [/\b(?:found(?:ed|ation|ing)|establish\w*|created)\b/, "founded|established|foundation|formed|created|fondé|fondée|créé|créée", "since", YEAR],
  [/\b(?:born|birth|birthday)\b/, "born|birth|birthday|né|née", "", YEAR], [/\b(?:died|death|die)\b/, "died|death|dead|mort|morte", "", YEAR],
  [/\b(?:who )?invent\w*\b/, "invented|inventor|invention|patented|inventé", "developed", ""],
  [/\b(?:architect|design(?:ed|er)?)\b/, "architect|architects|designed|designer|architecte", "built by", ""],
  [/\b(?:height|tall|high|elevation|altitude)\b/, "height|tall|high|elevation|altitude|hauteur|culmine|above sea level", "summit|peak|highest|tallest|mountain", UNIT],
  [/\b(?:depth|deep)\b/, "depth|deep|profondeur|profond", "", UNIT], [/\b(?:width|wide|breadth|(?<!life )span)\b/, "width|wide|span|breadth|largeur|large de", "", UNIT],
  [/\b(?:diameter|radius|across)\b/, "diameter|radius|across|diamètre", "", UNIT], [/\b(?:distance|far)\b/, "distance|away|far", "from", String.raw`${UNIT}|million|billion`],
  [/\b(?:length|long|distance run)\b/, "length|long|longueur|longue de|long de|lengths", "runs|km|kilometres|kilometre|kilometers|kilometer|metres|meters|miles|mile", UNIT],
  [/\b(?:size|dimensions?)\b/, "size|dimensions|measures|measuring|taille", "covers|area", `${UNIT}|\\d[\\d\\s.,\u202f]*(?:km2|km²|sq|square|hectares|acres|inch)`],
  [/\b(?:area|surface)\b/, "area|superficie|covers", "square|hectares", String.raw`\d[\d\s.,\u202f]*(?:km2|km²|sq|square|m2|m²|hectares|acres)`],
  [/\b(?:weight|weigh|weighs|heavy|mass)\b/, "weight|weighing|weighs|weigh|mass|poids|pèse", "", String.raw`\d[\d\s.,\u202f]*(?:kg|g|t|tonnes?|tons?|lbs?|pounds|mg|kilograms?|grams?)\b`],
  [/\b(?:speed|how fast)\b/, "speed|fast|faster|rate|vitesse", "reach|grow|per hour|an hour", String.raw`\d[\d\s.,\u202f]*\s?(?:km\/h|mph|m\/s|knots|km|cm|mm|m|miles)\b`],
  [/\b(?:life ?span|life expectancy|how old|age)\b/, "lifespan|life span|live for|lives for|live|years old|aged", "years", String.raw`\d+(?:[\s–-]+\d+)? (?:years|days|weeks|months)`],
  [/\b(?:country|countries|location|where|located)\b/, "country|location|located|located in|lies in|pays|situé|située", "in", ""],
  [/\b(?:phone|telephone)\b/, "phone|telephone|tel|téléphone|call", "", String.raw`\d[\d\s().+-]{6,}`], [/\baddress\b/, "address|adresse", "located at|street|road|lane", String.raw`\d`],
];
const FILLERS = new Set("the a an of in is are was were it its has have had does do did many much how what when who which where why there total number year date exact name for to and or per by on at with from that this he she they".split(" "));
const EXTRA = /\b(?:toll|tax|parking)\b/; // no price of anything else
const words = (s) => s.split("|").filter(Boolean), bounded = (list) => (list.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "iu") : null);
const plain = (s) => String(s).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const LONGEST = 260, BEFORE = 110;

/** What to look for on a page for this fact: { strong, weak, need }. */
export function wanted(fact) {
  const f = plain(fact), own = f.split(" ").filter((w) => w.length > 2 && !FILLERS.has(w));
  const count = /\b(?:how many|number of) (\w+)/.exec(f)?.[1], kind = KINDS.find(([re]) => re.test(f));
  if (kind && !(count && !/people|inhabitants|residents|spectators|visitors|seats/.test(count)) && !EXTRA.test(f)) return { strong: words(kind[1]), weak: words(kind[2]), need: kind[3] };
  if (count) return { strong: [count, count.replace(/s$/, "")], weak: [], need: COUNT };
  return { strong: own.length > 1 ? [own.join(" ")] : own, weak: own.length > 1 ? own : [], need: "" };
}

// "Panama Canal … opened in 1914" on the page about the Kiel Canal: a line with only a part of the name mostly speaks of something else.
const ofName = (share) => (share === 1 ? 3 : share > 0 ? -3 : 0);
/** Does the line name another thing of the same kind: "Panama Canal" for the Kiel Canal? */
const another = (line, parts) => [...line.matchAll(/(\p{Lu}[\p{L}'’.-]+) (?=(\p{Lu}[\p{L}\p{N}]+))/gu)].some(([, before, word]) => parts.includes(plain(word)) && !parts.includes(plain(before)) && !/^(?:The|A|An|This|In|Of|Both|Unlike|From|Le|La|Der|Die|Das|El)$/.test(before));
/** What the box beside an article says of `fact`. Prices and hours have lists of their own below (`listed`). */
const inBox = (text, fact, w, need) => (LISTED.test(plain(fact)) ? [] : boxed(text, fact, { words: w.strong, need }));
/** The box first, and then the sentence: two different figures both stay. */
export function place(text, name, fact) {
  const w = wanted(fact), box = inBox(text, fact, w, w.need ? new RegExp(w.need, "iu") : null), said = sentence(text, name, fact);
  return box.length ? [...box, ...(said ? [said] : [])].join(" | ") : said;
}
/** The shortest place of `text` that speaks of `fact`, in the page's own words, or null. A line with the name in it comes before one without. */
function sentence(text, name, fact) {
  const w = wanted(fact), strong = bounded(w.strong), weak = bounded(w.weak), need = w.need ? new RegExp(w.need, "iu") : null;
  if (!strong && !weak) return null;
  const parts = plain(name).split(" "), lines = passages(text, [...w.strong, ...w.weak], 6000).split("\n").filter(Boolean);
  let best = null;
  for (const line of lines) {
    const s = strong?.exec(line), k = s ?? weak?.exec(line), at = need?.exec(line);
    if (!k || (need && !at)) continue;
    if (!s && !need && !w.weak.every((x) => plain(line).includes(x))) continue;
    const here = ` ${plain(line)} `, share = parts.filter((p) => here.includes(` ${p} `)).length / parts.length;
    if (share < 1 && another(line, parts)) continue;
    const score = (s ? 4 : 0) + ofName(share) + (at ? 1.5 - Math.min(1.5, Math.abs(at.index - k.index) / 80) : 0) - Math.min(1, line.length / 600);
    if (!best || score > best.score) best = { score, line, from: Math.min(k.index, at?.index ?? k.index) };
  }
  if (!best) return null;
  const from = best.line.length > LONGEST ? Math.max(0, best.from - BEFORE) : 0, cut = best.line.slice(from, from + LONGEST);
  return `${from ? "…" : ""}${cut}${from + LONGEST < best.line.length ? "…" : ""}`;
}

const MILLIONS = /\d\s?(?:million|billion|millionen|millions|mio)\b/iu;
const PRICED = new RegExp(MONEY, "iu"), EACH = 420, LISTED = /\b(?:price|prices|cost|costs|fee|fare|ticket|tickets|admission|hours|times)\b/;
/** A price list or a table of hours as "Reduced: 200 CZK": there the amount stands alone, and only the short line above or before it says whose it is. The
 * ticket page of Prague Castle gave nothing but the free park at Lány before (28 Dec 2026). */
const BUTTON = /^(?:more info\w*|read more|learn more|buy|book|order|select|add|view)\b[^:]{0,24}$/i;
const FROM = /\b(?:from|starting(?: at| from)?|vanaf|ab|à partir de|desde|da|p\.? ?p\.?|per person|each)\b/giu;
function listed(text, need, hours) {
  const all = String(text).split(/[\n\r]+/).map((l) => l.replace(/[\s\u00a0]+/g, " ").trim()).filter(Boolean), out = [];
  const every = new RegExp(need.source, "giu"), bare = (l) => BUTTON.test(l) || l.replace(every, "").replace(FROM, "").replace(/[^\p{L}]/gu, "").length < 4;
  all.forEach((l, i) => {
    if (l.length > 140 || l.endsWith("?") || !need.test(l) || (hours && (PRICED.test(l) || /\bages?\b/i.test(l)))) return;
    let k = i - 1; while (k > i - 6 && k >= 0 && bare(l) && bare(all[k])) k--; // two amounts beside each other, or "from" above an amount, belong to the name above them
    const label = bare(l) && all[k]?.length < 90 && !bare(all[k]) ? all[k].replace(/:$/, "") : null;
    if (label || !bare(l)) out.push(label ? `${label}: ${l}` : l);
  });
  return [...new Set(out)];
}
const PRICED_FACT = /\b(?:price|prices|cost|costs|fee|fees|fare|tickets?|admission)\b/i, AGE_WORD = /^(?:years?|old|aged?|ages)$/, WHO = /^(?:adults?|child(?:ren)?|kids?|students?|seniors?|youth|teen\w*)$/;
/** What the page of one place, opened by its address, says of `fact`: up to EACH characters in the page's own words, or null. The name counts for
 * nothing here, since the whole page is about it; the fact's own words do ("child price": also the line with "Child"). */
export function placesOn(text, fact, each = EACH) {
  const w = wanted(fact), need = w.need ? new RegExp(w.need, "iu") : null, price = PRICED_FACT.test(fact), own = plain(fact).split(" ").filter((x) => x.length > 2 && !FILLERS.has(x) && !(price && AGE_WORD.test(x)));
  const ticket = /\b(?:tickets?|admission|entry|entrance|fee|fare|adults?|child(?:ren)?)\b/.test(plain(fact)), large = (l) => ticket && MILLIONS.test(l); // a zoo that cost 3.5 million euros to build is no ticket
  const lines = passages(text, [...new Set([...own, ...w.strong, ...w.weak])], 4000).split("\n").filter((l) => l && (!need || need.test(l)) && !large(l));
  const LIST = need && LISTED.test(plain(fact)) ? listed(text, need, /\b(?:hours|times)\b/.test(plain(fact))).filter((l) => !large(l)) : [];
  const box = inBox(text, fact, w, need);
  if (!lines.length && !LIST.length) return box.length ? box.join(" | ") : null;
  // "Children (aged 3 to 15 years) CZK 250" is the answer to "adult and 9 year old child ticket price"; the family's ticket and the annual pass, whose lines
  // hold more of these words, took its room (Prague Zoo, 29 Dec 2026).
  const people = own.filter((x) => WHO.test(x)), whose = (low) => (!price || !people.length ? 0 : people.some((x) => low.startsWith(` ${x}`)) ? 3 : /^ (?:famil|group|school|annual|season|member)/.test(low) && !/\b(?:famil|group|school|annual|season|member)/.test(plain(fact)) ? -5 : 0);
  const hits = (l) => { const low = ` ${plain(l)} `; return whose(low) + own.filter((x) => low.includes(` ${x}`)).length * 2 + w.strong.filter((x) => low.includes(` ${plain(x)} `)).length + (need && w.weak.some((x) => low.includes(` ${plain(x)} `)) ? 0.5 : 0); };
  // "10:00 - 18:00 daily" says little without the short line above it: "April to September".
  const all = String(text).split(/[\n\r]+/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean), above = (l) => { const i = l.length < 60 ? all.indexOf(l) : -1, b = all[i - 1]; return i > 0 && b.length < 40 && !lines.some((x) => x.startsWith(b)) ? `${b}: ${l}` : l; };
  for (const l of LIST) if (!lines.some((x) => x.includes(l) || (l.includes(x) && x.length > 12))) lines.push(l);
  let room = each - box.join(" | ").length;
  const kept = lines.map((l, i) => ({ l: above(l).slice(0, LONGEST), i, n: hits(l) })).map((x) => (LIST.includes(lines[x.i]) ? { ...x, l: lines[x.i], n: x.n + 1 } : x)).filter((x) => x.n || !w.strong.length).sort((a, b) => b.n - a.n || a.i - b.i).filter((x) => room >= x.l.length + 3 && (room -= x.l.length + 3));
  const both = [...box, ...kept.sort((a, b) => a.i - b.i).map((x) => x.l)];
  return both.length ? both.join(" | ") : null;
}
