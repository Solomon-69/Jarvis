// The prices and clock times in a text, as numbers that can be compared: "€15.40", "15,40 €" and "EUR 15.40" are one price, "5:30pm", "17:30" and "17h30"
// one time. For a written cell only what is surely a price or a time counts; for a page everything that could be one, so that a doubt is never raised by
// another way of writing.
const SIGN = String.raw`[€$£¥]|US\$|\b(?:EUR|GBP|USD|CHF|DKK|SEK|NOK|ISK|HUF|PLN|CZK|kr\.?|Kč|zł|Ft)(?![\p{L}])`, WORD = String.raw`[€$£¥]|(?:EUR|euros?|GBP|pounds?|USD|dollars?|CHF|francs?|DKK|SEK|NOK|ISK|HUF|PLN|CZK|kr|Kč|zł|Ft|yen|kroner|kronor)(?![\p{L}])`;
const NUM = String.raw`\d{1,3}(?:[ .,\u00a0\u202f’']\d{3})+(?:[.,]\d{2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)`;
const PRICE = new RegExp(String.raw`(?:${SIGN})\s?(${NUM})(?:\s?[-–]\s?(?:${SIGN})?\s?(${NUM}))?|(?<![\d.,:])(?:(${NUM})\s?[-–]\s?)?(${NUM})(?:[.,][-–])?\s?(?:${WORD})`, "giu");

/** "1,250.50", "1.250,50" and "15,4" in hundredths. */
export function cents(s) {
  const t = String(s).replace(/[ \u00a0\u202f’']/g, ""), m = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(t);
  return Number(m[1].replace(/[.,]/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
}
export const pricesIn = (text) => new Set([...String(text).matchAll(PRICE)].flatMap((m) => m.slice(1).filter(Boolean).map(cents)));
/** The text without its prices: "15.40 €" is no time. */
export const withoutPrices = (text) => String(text).replace(PRICE, " ");
const LISTED = /adult|child|kid|reduc|concession|student|senior|famil|price|ticket|admission|entry|fee|tarif|plein|réduit|enfant|erwachsen|kind|ermäßigt|preis|eintritt|adult[oi]|ridott|bambin|niñ|entrada|volwassen|voksen|barn|vuxen/iu;
/** Everything on a page that could be a price: also "Adulte 14,00", and a bare number in a short line that speaks of tickets. */
export function possiblePrices(text) {
  const all = pricesIn(text);
  for (const m of String(text).matchAll(/(?<![\d.,:])\d{1,4}[.,]\d{2}(?![\d.,:])/g)) all.add(cents(m[0]));
  const lines = String(text).split(/[\n\r|]+/);
  lines.forEach((l, i) => { if (l.length < 90 && (LISTED.test(l) || (/^\s*\d+\s*$/.test(l) && LISTED.test(lines[i - 1] ?? "")))) for (const m of l.matchAll(/(?<![\d.,:])\d{1,4}(?![\d.,:]?\d)/g)) all.add(cents(m[0])); });
  return all;
}

const FREE = /\b(?:free|gratis|gratuit[eos]?s?|gratuitement|kostenlos|kostenfrei|libre|no charge|complimentary|zdarma|ilmainen|maksuton|bezpłatn\w*|ingyenes)\b|(?<![\p{L}])freier eintritt|eintritt frei|(?<![\d.,])0(?:[.,]00)?\s?(?:€|£|eur|chf|kr)|[€£$]\s?0(?:[.,]00)?(?![\d.,])/iu;
export const saysFree = (text) => FREE.test(String(text));

const TIME = /(?<![\d.,:€$£])(\d{1,2})(?:\s?[:.h]\s?([0-5]\d))?\s?(a\.?m\b\.?|p\.?m\b\.?|h\b|uhr\b)?(?![\d%])/giu;
const RANGE = /(?<![\d.,:€$£])(\d{1,2})\s?(?:[-–—]|to|until|bis|à|a|tot|til)\s?(\d{1,2})(?!\d|[.,:]\d|\s?%)/giu;
const half = (h, end) => (/^p/i.test(end ?? "") && h < 12 ? h + 12 : /^a/i.test(end ?? "") && h === 12 ? 0 : h), midnight = (n) => (n === 1440 ? 0 : n);
/** Clock times in minutes. Written ones have minutes, am, pm, h, or stand in a range such as "9–17". */
export function timesIn(text) {
  const s = String(text), out = new Set();
  for (const m of s.matchAll(TIME)) if ((m[2] || m[3]) && Number(m[1]) <= 24) out.add(midnight(half(Number(m[1]), m[3]) * 60 + Number(m[2] ?? 0)));
  for (const m of s.matchAll(RANGE)) for (const h of [m[1], m[2]]) if (Number(h) <= 24 && !m[0].match(/^\d+\s?[-–—]\s?0\d/)) out.add(midnight(Number(h) * 60));
  if (/\b(?:noon|midday)\b/i.test(s)) out.add(720);
  if (/\bmidnight\b/i.test(s)) out.add(0);
  return out;
}
/** Every clock time a page could mean: "10 to 6" is also ten in the evening and six in the evening. */
export function possibleTimes(text) {
  const all = timesIn(text), s = String(text);
  for (const m of s.matchAll(TIME)) { const h = Number(m[1]), n = h * 60 + Number(m[2] ?? 0); if (h <= 24 && (m[2] || m[3] || /[-–—]|to|until/.test(s.slice(m.index - 4, m.index) + s.slice(m.index + m[0].length, m.index + m[0].length + 4)))) { all.add(midnight(n)); if (h <= 12 && !m[3]) all.add(midnight(n + 720)); } }
  return all;
}
export const clock = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
