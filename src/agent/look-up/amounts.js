// The prices and clock times in a text, as numbers that can be compared: "€15.40", "15,40 €" and "EUR 15.40" are one price, "5:30pm", "17:30" and "17h30"
// one time. For a written cell only what is surely a price or a time counts; for a page everything that could be one, so that a doubt is never raised by
// another way of writing. Pages in English, French, German, Italian, Spanish, Dutch, Danish and Czech were tried (29 Dec 2026).
const END = String.raw`(?![\p{L}])`, SIGN = String.raw`[€$£¥]|US\$|\b(?:EUR|GBP|USD|CHF|DKK|SEK|NOK|ISK|HUF|PLN|CZK|kr\.?|Kč|zł|Ft)${END}`, WORD = String.raw`[€$£¥]|(?:EUR|euros?|GBP|pounds?|USD|dollars?|CHF|francs?|DKK|SEK|NOK|ISK|HUF|PLN|CZK|kr|Kč|zł|Ft|yen|kroner|kronor|korun)${END}`;
const NUM = String.raw`\d{1,3}(?:[ .,\u00a0\u202f’']\d{3})+(?:[.,]\d{2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)`;
const PRICE = new RegExp(String.raw`(?:${SIGN})\s?(${NUM})(?:\s?[-–]\s?(?:${SIGN})?\s?(${NUM}))?|(?<![\d.,:])(?:(${NUM})\s?[-–]\s?)?(${NUM})(?:[.,][-–])?\s?(?:${WORD})`, "giu");
const MONTH = String.raw`(?:jan|feb|mar|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez|gen|mag|giu|lug|ago|set|ott|dic|ene|abr|janv|févr|avr|juin|juil|août|déc)\p{L}*\.?`;
/** Dates, ages and lengths of time: numbers that are neither a price nor a time of the day. */
const OTHER = new RegExp([String.raw`\b\d{1,2}(?:\s?[-–—]\s?\d{1,2})?(?:st|nd|rd|th|\.)?\s?(?:of )?${MONTH}(?:\s\d{4})?`, String.raw`${MONTH}\s\d{1,2}(?:st|nd|rd|th)?(?![\d:.h]|\s?[ap]\.?m)`, String.raw`(?<!\d)\d{1,2}\.\d{1,2}\.(?:\d{2,4})?(?!\d)`,
  String.raw`\b(?:ages?|aged|under|over|above|from age|unter|ab|über|moins de|plus de|bis zu|sotto i|fino a|menores de|onder|t\/m|pod|do)\s\(?\d{1,2}(?:\s?[-–—]\s?\d{1,2})?(?:s|\s?(?:years?|jahren?|ans|anni|años|jaar|let|år))?\)?(?![\d:.h]|\s?(?:[ap]\.?m|uhr|hodin))`,
  String.raw`\b\d{1,2}(?:\s?[-–—]\s?\d{1,2})?\s?(?:years?|yrs?|jahren?|ans|anni|años|jaar|let|år|year-olds?|-year-olds?)${END}`, String.raw`\b\d{1,3}(?:[.,]\d)?(?:\s?[-–—]\s?\d{1,3})?\s?(?:hours?|hrs?|stunden?|std|min(?:s|utes?|uten|uti)?)${END}`,
  String.raw`\b(?:about|allow|takes?|plan|circa|ca\.?|around|for|approx\.?|~)\s?\d{1,2}(?:\s?[-–—]\s?\d{1,2})?\s?h${END}`].join("|"), "giu");
export const withoutOther = (text) => String(text).replace(/\b24\s?(?:hours|hrs|h|stunden|heures|ore|horas|uur|hodin)\b/giu, "0:00").replace(OTHER, " ");

/** "1,250.50", "1.250,50" and "15,4" in hundredths. */
export function cents(s) {
  const t = String(s).replace(/[ \u00a0\u202f’']/g, ""), m = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(t);
  return Number(m[1].replace(/[.,]/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
}
export const pricesIn = (text) => new Set([...String(text).matchAll(PRICE)].flatMap((m) => m.slice(1).filter(Boolean).map(cents)));
/** The text without its prices: "15.40 €" is no time. */
export const withoutPrices = (text) => String(text).replace(PRICE, " ");
/** The currencies that are named: "€29 (about £25)" has two, and the second is worked out. */
export const currencies = (text) => new Set([...String(text).matchAll(/€|£|\$|¥|\b(?:eur|gbp|usd|chf|dkk|sek|nok|czk|pln|huf)/gi)].map((m) => ({ eur: "€", gbp: "£", usd: "$" })[m[0].toLowerCase()] ?? m[0].toLowerCase()));

const LISTED = /adult|child|kid|reduc|concession|student|senior|famil|price|ticket|admission|entry|fee|general|standard|tarif|plein|réduit|enfant|erwachsen|kind|ermäßigt|preis|eintritt|biglietto|inter[oi]|prezz|ridott|bambin|niñ|entrada|precio|volwassen|toegang|prijs|voksen|voksne|barn|vuxen|pris|dospěl|dět|vstup|základní|plné/iu;
/** Everything on a page that could be a price: also "Adulte 14,00", "Precio: 12", "250,-" and a bare number in a short line that speaks of tickets. */
export function possiblePrices(text) {
  const all = pricesIn(text), clean = withoutOther(text);
  for (const m of clean.matchAll(/(?<![\d.,:])(\d{1,4}[.,]\d{2})(?![\d.,:])|(?<![\d.,:])(\d{1,5}),[-–]/g)) all.add(cents(m[1] ?? m[2]));
  const lines = clean.split(/[\n\r|]+/);
  lines.forEach((l, i) => { if (l.length < 90 && (LISTED.test(l) || /^[^:\d]{2,40}:\s*\d{1,4}\s*$/.test(l) || (/^\s*\d+\s*$/.test(l) && LISTED.test(lines[i - 1] ?? "")))) for (const m of l.matchAll(/(?<![\d.,:])\d{1,4}(?![\d.,:]?\d)/g)) all.add(cents(m[0])); });
  return all;
}

const NOT_ENTRY = /\b(?:free|gratis|kostenlos\p{L}*|gratuit\p{L}*)\s(?:cancel\p{L}*|wi-?fi|wlan|parking|app|maps?|shuttle|audio\s?guides?|guides?|download|time|choice|delivery|storno\p{L}*|stornierung|annulation|cancelación|cancellazione)|\b(?:feel|toll|barrier|smoke|gluten|step|hassle|hands|duty|tax)[- ]free\b/giu;
const FREE = /\b(?:free|gratis|gratuit\p{L}*|kostenlos\p{L}*|kostenfrei\p{L}*|libre|liber[oa]|no charge|complimentary|zdarma|ilmainen|maksuton|bezpłatn\p{L}*|ingyenes)(?![\p{L}])|vstup vol\p{L}+|eintritt[^.\n]{0,20}\bfrei(?![\p{L}])|freier eintritt|(?:admission|entry|entrance|fee|charge)s?\s?:?\s?(?:none|nil)\b|(?<![\d.,])0(?:[.,]00)?\s?(?:€|£|eur|chf|kr)|[€£$]\s?0(?:[.,]00)?(?![\d.,])/iu;
export const saysFree = (text) => FREE.test(String(text).replace(NOT_ENTRY, " "));
const GROWN = String.raw`(?:adults?|erwachsene\p{L}*|adultes?|adult[oi]s?|volwassen\p{L}*|voksne?|full price|plein tarif|intero|dospěl\p{L}*|general|standard)`, ADULT_PAYS = new RegExp(String.raw`${GROWN}[^\n.;|]{0,30}?(?:[€£$]|chf|kr)?\s?[1-9]\d*`, "iu"), ALL_FREE = new RegExp(String.raw`${GROWN}[^\n.;|\d]{0,25}(?:free|gratis|gratuit|kostenlos|frei)|(?:free|gratis) (?:admission|entry|entrance|for (?:all|everyone|adults))|(?:admission|entry|entrance|museum|entrée|eintritt|entrada|ingresso|vstup)[^\n.;|\d]{0,20}(?:free|gratis|gratuit|kostenlos|frei|liber|vol)(?![^\n.;|]{0,12}(?:under|unter|for child|enfants))`, "iu");
/** The page has a price for grown-ups and nothing says that they get in for nothing. */
export const adultsPay = (text) => { const t = withoutOther(String(text).replace(NOT_ENTRY, " ")); return ADULT_PAYS.test(t) && !ALL_FREE.test(t); };

const TIME = /(?<![\d.,:€$£])(\d{1,2})(?:\s?[:.h]\s?([0-5]\d))?\s?(a\.?m\b\.?|p\.?m\b\.?|h(?![\p{L}])|heures?\b|uhr\b|hodin\b|uur\b)?(?![\d%])/giu;
const RANGE = /(?<![\d.,:€$£])(\d{1,2})\s?(?:[-–—]|to|until|till|bis|à|a|alle|al|tot|til|do|às)\s?(\d{1,2})(?!\d|[.,:]\d|\s?%)/giu;
const half = (h, end) => (/^p/i.test(end ?? "") && h < 12 ? h + 12 : /^a/i.test(end ?? "") && h === 12 ? 0 : h), midnight = (n) => n % 1440, real = (h, m) => h < 24 || (h === 24 && !Number(m ?? 0));
/** Clock times in minutes. Written ones have minutes, am, pm, h, or stand in a range such as "9–17". */
export function timesIn(text) {
  const s = withoutOther(text), out = new Set();
  for (const m of s.matchAll(TIME)) if ((m[2] || m[3]) && real(Number(m[1]), m[2])) out.add(midnight(half(Number(m[1]), m[3]) * 60 + Number(m[2] ?? 0)));
  for (const m of s.matchAll(RANGE)) for (const h of [m[1], m[2]]) if (Number(h) <= 24) out.add(midnight(Number(h) * 60 + (h === m[2] && /^\s?p\.?m/i.test(s.slice(m.index + m[0].length)) && Number(h) < 12 ? 720 : 0)));
  if (/\b(?:noon|midday)\b/i.test(s)) out.add(720);
  if (/\bmidnight\b/i.test(s)) out.add(0);
  return out;
}
/** Every clock time a page could mean: "10 to 6" is also ten in the evening and six in the evening. */
export function possibleTimes(text) {
  const all = timesIn(text), s = withoutOther(text), both = (n) => { all.add(midnight(n)); if (n <= 720 + 59) all.add(midnight(n + 720)); };
  for (const m of s.matchAll(TIME)) if (m[2] && !/^[ap]/i.test(m[3] ?? "") && real(Number(m[1]), m[2])) both(Number(m[1]) * 60 + Number(m[2]));
  for (const m of s.matchAll(RANGE)) for (const h of [m[1], m[2]]) if (Number(h) <= 24) both(Number(h) * 60);
  for (const m of s.matchAll(/(?<![\d.,:€$£])(\d{1,2})\s?(?:[-–—]|to|until|till)|(?:[-–—]|to|until|till)\s?(\d{1,2})(?![\d.,:]?\d)/giu)) if (Number(m[1] ?? m[2]) <= 24) both(Number(m[1] ?? m[2]) * 60);
  return all;
}
export const clock = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
