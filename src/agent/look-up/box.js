// The box of facts beside an article, and any table whose first column names what stands in the second: "Capacity ⇥ 105,000", or "Population" above
// "• 2026 census ⇥ 394,324". There the figure stands under the very word that was asked for. Until 31 Dec 2026 only sentences were looked at: "population" of
// Iceland gave "a car for every 1.5 inhabitants", and Jarvis went back to the page three times. The page's own words, nothing decided.
const plain = (s) => String(s).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const clean = (s) => String(s).replace(/\[[\p{L}\p{N} ]{1,8}\]/gu, "").replace(/[\s\u00a0\u202f\ufeff]+/g, " ").trim();
const BULLET = /^[•·–-]\s*/u, LABEL = 48, HEAD_WORDS = 5, UNDER = 6, ROWS = 3, VALUE = 110, NEAR = 80;
/** Another measure of the same thing, which has to be asked for by its name. */
const OTHER = /\b(?:density|rank|per|growth|rate|code|prefix|website)\b/;

/** The lines of a page as [label, value, is it a row]; value is null for a line that is no row. A row whose value came on the next line is one row again. */
function rowsOf(text) {
  const lines = String(text).split(/[\n\r]+/).filter((l) => l.trim()), out = [];
  for (const l of lines) {
    const cells = l.split("\t").map(clean), last = out.at(-1);
    if (!cells[0] && last && last[1] === null) { last[1] = cells.slice(1).filter(Boolean).join(" ") || null; continue; }
    if (cells.length === 1 && last && last[1] === null && /^\(.{1,30}\)$/.test(cells[0])) { last[0] = `${last[0]} ${cells[0]}`; continue; } // "Population" and below it "(2025)"
    const value = cells.slice(1).filter(Boolean).join(" ") || null, before = last && last[1] === null && last[0].length < LABEL && /^\p{Ll}/u.test(cells[0]) && value;
    if (before) out.pop(); // "Capital" and below it "and largest city ⇥ Lisbon"
    out.push([before ? `${last[0]} ${cells[0]}` : cells[0], value, cells.length > 1]); // the third: it is a row, though its value may be empty
  }
  return out;
}

/** Up to ROWS lines "label: value" of the box that answer: `words` say it, `need` has to stand in the value. */
export function boxed(text, fact, { words, need }) {
  const asked = plain(fact), rows = rowsOf(text), wants = words.map(plain).filter(Boolean), found = [];
  const names = (label) => { const l = ` ${plain(label.replace(/\([^)]*\)/g, " "))} `; return l.trim().split(" ").length <= HEAD_WORDS && wants.some((w) => l.includes(` ${w} `)) && (!OTHER.test(l) || OTHER.test(asked)); };
  const fits = (value) => value && (!need || need.test(value));
  for (let i = 0, first = null; i < rows.length && found.length < ROWS && (first === null || i - first < NEAR); i++) {
    const [label, value, row] = rows[i];
    if (!label || label.length > LABEL || !names(label)) continue;
    if (fits(value)) { found.push(`${label.replace(BULLET, "")}: ${value.slice(0, VALUE)}`); first ??= i; continue; }
    if (value !== null) continue;
    for (let k = i + 1; k <= i + UNDER && rows[k] && found.length < ROWS; k++) {
      const [under, v] = rows[k], name = under.replace(BULLET, "");
      if (row && v === null && /^\d/.test(name) && name.length < LABEL && fits(name)) { found.push(`${label}: ${name}`); first ??= i; continue; } // "Capacity", and below it "62,652 (current)"
      if (!BULLET.test(under) && !(need && fits(v))) break;
      if (fits(v) && (!OTHER.test(plain(name)) || OTHER.test(asked))) { found.push(`${label}, ${name}: ${v.slice(0, VALUE)}`); first ??= i; }
    }
  }
  return [...new Set(found)];
}
