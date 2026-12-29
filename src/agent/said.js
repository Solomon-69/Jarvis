// Dates, times, prices, years, phone numbers and units the way people write and say them in English: "29th December", "half past three",
// "12 euros 50". `written` is for what the app shows, `spoken` for the voice alone. Other languages stay as they are.
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const SHORT = { Jan: "January", Feb: "February", Mar: "March", Apr: "April", Jun: "June", Jul: "July", Aug: "August", Sep: "September", Sept: "September", Oct: "October", Nov: "November", Dec: "December" };
const M = `${MONTHS}|${Object.keys(SHORT).join("|")}`;
const full = (m) => SHORT[m] ?? m;

/** 1 -> "1st", 12 -> "12th", 23 -> "23rd" */
export const ordinal = (n) => `${n}${Math.floor(n / 10) % 10 === 1 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
const day = (d) => +d >= 1 && +d <= 31;

/** "29 December" and "December 29" become "29th December". A date in a file's name, an address or a quotation in another form stays. */
export function written(text) {
  if (typeof text !== "string") return text;
  return text
    .replace(new RegExp(`(?<![\\w./:-])(\\d{1,2})(\\s*[-–]\\s*|\\s+(?:to|and)\\s+)(\\d{1,2}) (${M})\\b\\.?(?![\\w/-])`, "g"), (s, a, mid, b, m) => (day(a) && day(b) ? `${ordinal(+a)}${mid}${ordinal(+b)} ${full(m)}` : s))
    .replace(new RegExp(`(?<![\\w./:-])(\\d{1,2}) (${M})\\b(?!\\.\\w|[/-])`, "g"), (s, d, m) => (day(d) ? `${ordinal(+d)} ${full(m)}` : s))
    .replace(new RegExp(`\\b(${MONTHS}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d|%|[ ]?(?:am|pm)\\b)(, (?=\\d{4}\\b))?`, "g"), (s, m, d, comma) => (day(d) && m !== "May" ? `${ordinal(+d)} ${m}${comma ? " " : ""}` : day(d) && comma ? `${ordinal(+d)} ${m} ` : s));
}

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const under100 = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
/** 1987 -> "nineteen eighty-seven", 2005 -> "two thousand and five", 2026 -> "twenty twenty-six" */
export function year(y) {
  const a = Math.floor(y / 100), b = y % 100;
  if (y >= 2000 && y < 2010) return b ? `two thousand and ${ONES[b]}` : "two thousand";
  return `${under100(a)} ${b === 0 ? "hundred" : b < 10 ? `oh ${ONES[b]}` : under100(b)}`;
}
function clock(h, m, half = "") {
  const pm = half ? /p/i.test(half) : h >= 12, h12 = h % 12 || 12;
  if (h === 0 && m === 0 && !half) return "midnight";
  if (h === 12 && m === 0) return pm ? "noon" : "midnight";
  return `${h12}${m ? (m < 10 ? ` oh ${m}` : `:${String(m).padStart(2, "0")}`) : ""} ${pm ? "pm" : "am"}`;
}
const MONEY = { "€": ["euro", "euros"], "$": ["dollar", "dollars"], "£": ["pound", "pounds"] };
const money = (sign, n, dec, big) => {
  const whole = +n.replace(/,/g, ""), [one, many] = MONEY[sign];
  if (big) return `${n}${dec ? `.${dec}` : ""} ${big} ${many}`;
  const cents = dec ? +dec.padEnd(2, "0") : 0;
  return !whole && cents ? `${cents} ${sign === "£" ? "pence" : "cents"}` : `${n} ${whole === 1 ? one : many}${cents ? ` ${cents < 10 ? `oh ${cents}` : cents}` : ""}`;
};
const UNITS = { km: "kilometre", m: "metre", cm: "centimetre", mm: "millimetre", kg: "kilo", g: "gram", l: "litre", ml: "millilitre", MB: "megabyte", GB: "gigabyte", TB: "terabyte", KB: "kilobyte", kB: "kilobyte", ms: "millisecond", min: "minute", h: "hour", mi: "mile", ft: "foot", lb: "pound" };
const plural = (n, u) => (+n === 1 ? u : u === "foot" ? "feet" : `${u}s`);

const NAMES = MONTHS.split("|"), DAYS = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" }, D = Object.keys(DAYS).join("|");
const dated = (s, y, m, d) => (day(d) && +m >= 1 && +m <= 12 ? `${+d} ${NAMES[m - 1]} ${y}` : s);
/** Forms made for the eye, first turned into the usual ones: "2026-12-30", "21/12/2026", "3:40 min", "9:00–17:30", "Mon–Fri", "1.299,50 €". 3/4/2026 stays: it is April here
 *  and March there. */
const plainer = (text) => text
  .replace(/(?<![\w./-])(\d{4})-(\d{2})-(\d{2})(?![\w/-])/g, dated)
  .replace(/(?<![\w./-])(\d{1,2})\/(\d{1,2})\/(\d{4})(?![\w/-])/g, (s, a, b, y) => (+a > 12 ? dated(s, y, b, a) : +b > 12 ? dated(s, y, a, b) : s))
  .replace(/(?<![\d:.])(\d{1,3}):([0-5]\d) ?min(?:utes?)?\b/g, (_, m, s) => `${+m} ${plural(m, "minute")}${+s ? ` ${+s}` : ""}`)
  .replace(/(?<![\d:.])(\d{1,2}:[0-5]\d) ?[–-] ?(\d{1,2}:[0-5]\d)(?![\d:])/g, "$1 to $2")
  .replace(new RegExp(`\\b(${D}) ?[–-] ?(${D})\\b`, "g"), (_, a, b) => `${DAYS[a]} to ${DAYS[b]}`)
  .replace(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+),(\d{2})(?= ?[€£])/g, (_, n, d) => `${n.replace(/\./g, ",")}.${d}`);

/** What the voice is given. */
export function spoken(text) {
  if (typeof text !== "string") return text;
  return written(plainer(text))
    .replace(/(?<![\w.])(\+\d{1,3}[ .-]?)?(\(?0?\d{1,4}\)?(?:[ .-]\d{2,4}){2,5})(?![\w.,]*\d)/g, (s) => { const d = s.replace(/\D/g, ""); return d.length >= 9 && d.length <= 15 && (/^\+|^\(?0/.test(s)) ? s.replace(/^\+/, "plus ").replace(/[().-]/g, " ").trim().split(/\s+/).map((p) => (p === "plus" ? p : p.split("").join(" "))).join(", ").replace("plus, ", "plus ") : s; })
    .replace(/([€$£])\s?(\d[\d,]*)(?:\.(\d{1,2}))?(?!\d)(?: ?(million|billion|thousand))?/g, (_, c, n, d, big) => money(c, n.replace(/,$/, ""), d, big) + (/,$/.test(n) ? "," : ""))
    .replace(/(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:[.,](\d{2}))? ?([€£])(?!\d)/g, (_, n, d, c) => money(c, n, d))
    .replace(/(?<![\d:.])([01]?\d|2[0-3]):([0-5]\d)(?::00)?(?![\d:])(?: ?(am|pm|a\.m\.|p\.m\.))?/gi, (s, h, m, half) => clock(+h, +m, half))
    .replace(/(-?\d+(?:\.\d+)?) ?°\s?([CF])?\b/g, (_, n, u) => `${n.replace("-", "minus ")} degrees${u === "F" ? " Fahrenheit" : ""}`).replace(/(\d)°/g, "$1 degrees")
    .replace(/(\d+(?:\.\d+)?) ?km\/h\b/g, "$1 kilometres an hour").replace(/(\d+(?:\.\d+)?) ?mph\b/g, "$1 miles an hour")
    .replace(/(?<![\w.])(\d+(?:[.,]\d+)*)\s?(km|cm|mm|kg|ml|MB|GB|TB|KB|kB|ms|min|mi|ft|lb|m|g|l|h)\b(?!['’/])/g, (_, n, u) => `${n} ${plural(n, UNITS[u])}`)
    .replace(new RegExp(`((?:${MONTHS}),? |\\b(?:in|since|from|until|till|by|before|after|year|of) )(1[1-9]\\d\\d|20\\d\\d)(?![\\d,.]?\\d|\\s?(?:${Object.keys(MONEY).map((c) => `\\${c}`).join("|")}|%|people|points|times|words|steps|files|kilo|met|mil|gram|euro|dollar|pound))`, "g"), (_, before, y) => before + year(+y))
    .replace(/(\d)\s?%/g, "$1 per cent");
}
