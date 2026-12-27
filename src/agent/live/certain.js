// Which words of a sentence that is still being spoken can be relied on. The recogniser reads the sentence again several times a second and
// changes its last words, and sometimes one far back ("Himaji", "Himagi"). A word is certain once two readings in a row agree on it
// (LocalAgreement-2, https://aclanthology.org/2023.ijcnlp-demo.3.pdf); a name that keeps changing does not hold up the words after it.
export const wordsOf = (t) => String(t ?? "").trim().split(/\s+/).filter(Boolean);
export const bare = (w) => String(w ?? "").toLowerCase().replace(/’/g, "'").replace(/^[^\p{L}\p{N}€$£¥]+|[^\p{L}\p{N}%€$£¥]+$/gu, "");

const far = (a, b) => { let row = [...b, ""].map((_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; };
const squeezed = (t) => wordsOf(t).map(bare).join("");
/** The same words, or the same as they sound: "He Maji Castle" and "Himaji Castle". Numbers have to be the same ones. */
export function alike(a, b, share = 0.25) {
  const [x, y] = [squeezed(a), squeezed(b)];
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 4 || Math.max(x.length, y.length) < 6 || x.replace(/\D/g, "") !== y.replace(/\D/g, "")) return false;
  return far(x, y) <= Math.max(x.length, y.length) * share;
}

/** For every word of `now`: does the reading before have it in the same order? */
function kept(was, now) {
  const [a, b] = [was.map(bare), now.map(bare)], out = new Array(b.length).fill(false);
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) out[from++] = true;
  const len = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= from; i--) for (let j = b.length - 1; j >= from; j--) len[i][j] = a[i] === b[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  for (let i = from, j = from; i < a.length && j < b.length;) { if (a[i] === b[j]) { out[j] = true; i++; j++; } else if (len[i + 1][j] >= len[i][j + 1]) i++; else j++; }
  return out;
}

const STEADY = 2; // so many agreed words after a changing one show that the reading has gone past it

export class Certain {
  constructor() { this.was = []; this.count = 0; }

  /** The number of words of `text` that are certain. `whole`: nothing more comes, or the voice has stopped: all of them. */
  next(text, { whole = false } = {}) {
    const now = wordsOf(text), same = kept(this.was, now);
    this.was = now;
    if (whole) return (this.count = now.length);
    let n = same.findIndex((s) => !s);
    if (n < 0) return (this.count = now.length);
    for (let i = n, run = 0; i < now.length; i++) { run = same[i] ? run + 1 : 0; if (run >= STEADY) n = i + 1; }
    return (this.count = n);
  }
}
