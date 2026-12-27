// The end of a long sentence, listened to once more. Said fast and without a pause, the last words of a long piece of sound are missing in the
// recogniser's text, while they are there when only the end is read ("a note called Jarvis" for "a note called Jarvis Test museum", 27 Dec 2026).
const RATE = 16000;
/** From this length on (samples) the end is read by itself too, and how much of it. */
export const LONG = 9 * RATE, END = 5 * RATE;
const MOST = 9;
const plain = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
const words = (t) => String(t ?? "").split(/\s+/).filter((w) => plain(w));

/** The very last word may have been cut in two itself: "street" of "streets". */
const alike = (a, b) => a === b || (a.length > 2 && b.startsWith(a)) || (a.length > 3 && b.length > 3 && a.slice(0, 4) === b.slice(0, 4));

/** How many words stand in both, in the same order. */
function shared(a, b) {
  let row = new Array(b.length + 1).fill(0);
  for (const w of a) row = b.reduce((next, v, i) => [...next, w === v ? row[i] + 1 : Math.max(row[i + 1], next[i])], [0]);
  return row.at(-1);
}

/** `whole` with the words that only `end`, the same sound's last seconds, still has. Both must share the words before them, or nothing is added. */
export function withEnd(whole, end) {
  const a = words(whole), b = words(end), A = a.map(plain), B = b.map(plain), before = A.slice(-7, -1);
  if (A.length < 2) return whole;
  let at = -1, best = 0;
  for (let i = 1; i < B.length; i += 1) {
    if (!alike(A.at(-1), B[i])) continue;
    // One small word may be heard differently ("a note called", "a no-called"): then more of the others have to be there.
    const same = shared(before, B.slice(Math.max(0, i - 7), i)), next = B[i - 1] === A.at(-2);
    if ((next || same >= 3) && same >= best) { at = i; best = same; }
  }
  const more = b.slice(at + 1);
  return at < 0 || !more.length || more.length > MOST ? whole : [...a.slice(0, -1), b[at], ...more].join(" ");
}
