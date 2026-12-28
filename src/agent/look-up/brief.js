// What look_up read of one name or page, said once and without what is no answer: each line stands under all the facts it answers, seven weekdays with the
// same hours are one line, and marks of the search page and sellers' ratings go. Four places with hours and prices were 12,000 characters, half of them the
// same price under "adult" and again under "child", and Claude thought 10 to 13 s over them before it wrote (28 Dec 2026). Nothing is decided here: two
// different figures both stay, whoever says them.
const MARK = /\s*\[[^\]|]{0,24}(?:surbrillance|highlight|hervorheb|resaltad|evidenzia)[^\]|]*(?:\]|$)\s*/giu, CUT_MARK = /\s*\[(?:\p{Lu}\p{L}{0,4}|(?:Début|Fin|Start|End|Beginning|Anfang|Ende) (?:de|of|der)\b[^\]]*)$/u;
/** "From US$18.74 · 4.5 (3,398)": what a seller of tickets has under its name, never the price at the place itself. */
const RATING = /·\s*\d[.,]\d\s*\(\s*\d/u;
const DAY = /^((?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|mon|tue|wed|thu|fri|sat|sun|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?)\s*:\s*(.*\d.*)$/iu;
const same = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The lines of one found text, clean. "Adult: €8 | Adult: €8: Reduced: €4" is "Adult: €8 | Reduced: €4". */
export function linesOf(found) {
  const raw = String(found).split(" | ").map((l) => l.replace(/\u2060/g, "").replace(MARK, " ").replace(CUT_MARK, "").replace(/\s+/g, " ").trim()).filter((l) => l && !RATING.test(l));
  // "Tickets: Regular: €15.40 | Regular: €15.40: Kids: free": the second line begins with the end of another one, and only what follows is new.
  const ends = (l) => raw.filter((x) => x !== l).flatMap((x) => { const i = x.indexOf(": "); return i < 0 ? [x] : [x, x.slice(i + 2)]; });
  const short = raw.map((l) => { const head = ends(l).filter((x) => /\d/.test(x) && l.startsWith(`${x}: `)).sort((a, b) => b.length - a.length)[0]; return head ? l.slice(head.length + 2) : l; });
  return short.filter((l, i) => same(l) && !short.some((x, k) => k !== i && ` ${same(x)} `.includes(` ${same(l)} `) && (same(x) !== same(l) || k < i)));
}

/** Weekdays with the same hours in one line: "Monday, Tuesday: 10:00 - 18:00". */
function days(lines) {
  const by = new Map(), out = [];
  for (const l of lines) {
    const m = DAY.exec(l);
    if (!m) { out.push(l); continue; }
    const key = same(m[2]), at = by.get(key);
    if (at) at.days.push(m[1]); else { const d = { days: [m[1]], says: m[2] }; by.set(key, d); out.push(d); }
  }
  return out.map((l) => (typeof l === "string" ? l : `${l.days.join(", ")}: ${l.says}`));
}

/** What was said already, for `known` of brief. */
export const saidOf = (found) => new Set(found.flatMap((f) => (f ? linesOf(f) : [])).map(same));

/** facts and what was found for each (null: nothing): the lines to say, each line once, under every fact it answers. */
export function brief(facts, found, known = new Set()) {
  const of = new Map();
  found.forEach((f, i) => { for (const l of f ? linesOf(f) : []) { const key = same(l); if (known.has(key)) continue; const e = of.get(key) ?? { l, facts: [] }; e.facts.push(facts[i]); of.set(key, e); } });
  const by = new Map();
  for (const { l, facts: f } of of.values()) { const label = f.join(", "); by.set(label, [...(by.get(label) ?? []), l]); }
  return [...by].map(([label, lines]) => `   ${label}: ${days(lines).join(" | ")}`);
}
