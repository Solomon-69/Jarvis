// Spoken sums for instant actions (instant.js): "add 12 and 44", "128 times 36", "15% of 80" become an expression of
// numbers and + - * / only, and evaluate() works it out without eval.
const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const WORD = new RegExp(`\\b(?:${[...Object.keys(UNITS), ...Object.keys(TENS), "hundred", "thousand", "million"].join("|")})(?:[\\s-]+(?:and\\s+)?(?:${[...Object.keys(UNITS), ...Object.keys(TENS), "hundred", "thousand", "million"].join("|")})\\b)*`, "gi");

function wordsToNumber(s) {
  let total = 0, part = 0;
  for (const w of s.toLowerCase().split(/[\s-]+/)) {
    if (w in UNITS) part += UNITS[w];
    else if (w in TENS) part += TENS[w];
    else if (w === "hundred") part = (part || 1) * 100;
    else if (w === "thousand" || w === "million") { total += (part || 1) * (w === "thousand" ? 1e3 : 1e6); part = 0; }
  }
  return total + part;
}

const N = String.raw`(-?\d+(?:\.\d+)?)`;
/** The expression a spoken sum means ("12+44"), or null when the words are anything else. */
export function spokenSum(text) {
  // "add twelve and forty four": the "and" between two sums is not part of a number.
  const lead = /^(add|sum|multiply|subtract|divide)\s+(.+?)\s+(and|to|by|from)\s+(.+)$/i.exec(text.trim());
  const nums = (s) => s.replace(/(\d),(?=\d{3}\b)/g, "$1").replace(WORD, (m) => String(wordsToNumber(m)));
  if (lead) {
    const a = nums(lead[2]), b = nums(lead[4]), verb = lead[1].toLowerCase(), one = new RegExp(`^${N}$`);
    if (one.test(a) && one.test(b)) {
      if (verb === "subtract") return lead[3].toLowerCase() === "from" ? `${b}-${a}` : null;
      return `${a}${{ add: "+", sum: "+", multiply: "*", divide: "/" }[verb]}${b}`;
    }
  }
  let s = ` ${nums(text)} `.toLowerCase();
  s = s.replace(new RegExp(`\\b(?:the )?sum of ${N} and ${N}(?![\\d.])`), "$1+$2").replace(new RegExp(`\\bhalf of ${N}(?![\\d.])`), "$1/2").replace(new RegExp(`${N} squared\\b`), "$1*$1").replace(new RegExp(`${N}\\s*(?:%|per ?cent) off ${N}(?![\\d.])`), "$2-$2*$1/100");
  // "15 times 12 and then take away 30": each "then" works on the result so far, as the = key does.
  s = s.replace(/,?\s*(?:\band\s+)?\bthen\b\s*(?=(?:add|plus|take away|subtract|minus|times|multiply|divide|over)\b)/g, "=");
  s = s.replace(/\badd\b/g, "+").replace(/\b(?:take away|subtract|take off)\b/g, "-").replace(/\b(?:multiply|times)(?: (?:it|that))? by\b/g, "*").replace(/\bdivide(?: (?:it|that))? by\b/g, "/");
  s = s.replace(new RegExp(`${N}\\s*(?:%|per ?cent)\\s+of\\s+${N}`), "$1/100*$2");
  s = s.replace(/\bplus\b/g, "+").replace(/\bminus\b|−/g, "-").replace(/\btimes\b|\bmultiplied by\b|×|(?<=\d\s*)x(?=\s*\d)/g, "*").replace(/\bdivided by\b|\bover\b|÷/g, "/").replace(/\s+/g, "");
  return /^-?\d+(?:\.\d+)?(?:[-+*/]-?\d+(?:\.\d+)?)+(?:=(?:[-+*/]-?\d+(?:\.\d+)?)+)*$/.test(s) ? s : null;
}

/** The value of an expression spokenSum made, or null (a division by zero). */
export function evaluate(expr) {
  const steps = expr.split("=");
  if (steps.length > 1) return steps.slice(1).reduce((v, part) => (v === null ? null : evaluate(`${v}${part}`)), evaluate(steps[0]));
  const t = expr.match(/\d+(?:\.\d+)?|[-+*/]/g) ?? [];
  let i = 0;
  const num = () => { let sign = 1; while (t[i] === "-") { sign = -sign; i++; } return sign * Number(t[i++]); };
  const product = () => { let v = num(); while (t[i] === "*" || t[i] === "/") v = t[i++] === "*" ? v * num() : v / num(); return v; };
  let v = product();
  while (i < t.length) v = t[i++] === "+" ? v + product() : v - product();
  return Number.isFinite(v) ? Number(v.toPrecision(12)) : null;
}
