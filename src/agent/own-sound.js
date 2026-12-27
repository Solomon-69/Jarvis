// Jarvis said "Closed 4 tabs", the microphone heard "Close bore tab", and it closed the last tab too (e11, 27 Dec 2026); on the M2 "Closed the tab"
// came back as "close the tab" and a second one was gone. Its answers name what it has just done, so its own voice reads like the same order once more.
// Words that were heard while it speaks are compared with what it says by their sound, word by word.
const SMALL = "zero one two three four five six seven eight nine ten eleven twelve".split(" ");
const ALIKE = 0.6, EACH = 0.2, WHOLE = 0.75, MANY = 24;

const words = (s) => (String(s ?? "").toLowerCase().normalize("NFKC").replace(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => (/^\d+$/.test(w) && SMALL[+w]) || w);

/** How many letters have to change to make one word of the other. */
function changes(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) row = row.reduce((out, _, j) => [...out, j === 0 ? i : Math.min(row[j] + 1, out[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))], []);
  return row[b.length];
}
const like = (a, b) => (a === b ? 1 : 1 - changes(a, b) / Math.max(a.length, b.length));

/** Do these words sound like a stretch of `line`? `begun`: the take is still being said, one word is enough. */
export function soundsLike(take, line, { begun = false } = {}) {
  const t = words(take), l = words(line);
  if (!t.length || t.length > MANY || (t.length < 2 && !begun)) return false;
  return l.some((_, i) => {
    const same = l.slice(i, i + t.length), one = same.length === t.length ? t.map((w, k) => like(w, same[k])) : [];
    if (one.length && Math.min(...one) >= EACH && one.reduce((a, b) => a + b, 0) / one.length >= ALIKE) return true;
    return t.length > 1 && [t.length - 1, t.length + 1].some((n) => i + n <= l.length && n > 0 && like(t.join(""), l.slice(i, i + n).join("")) >= WHOLE);
  });
}
