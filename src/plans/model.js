// What a plan is made of: things (lessons, people, guests) that go into slots (day and lesson, shift, table), and rules about them. Claude only says
// this once in short words; working a timetable out in its head took it 46 of 57 s (28 Dec 2026). Nothing here searches: see solve.js.
const DAY = /^\d{4}-\d\d-\d\d$/, SPAN = /^(\d{4}-\d\d-\d\d)\.\.(\d{4}-\d\d-\d\d)$/, WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MOST_SLOTS = 5000, MOST_THINGS = 3000, MOST_CELLS = 400_000, DAY_MS = 86_400_000;
const list = (v) => (Array.isArray(v) ? v : [v]);
const low = (v) => String(v).trim().toLowerCase();
const weekday = (iso) => WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()];

/** "2027-02-01..2027-02-28" is every day of it. */
export function valuesOf(v) {
  return list(v).flatMap((x) => {
    const m = SPAN.exec(String(x).replace(/\s/g, "")); if (!m) return [String(x)];
    const from = Date.parse(m[1]), days = (Date.parse(m[2]) - from) / DAY_MS;
    if (!(days >= 0 && days < 800)) throw new Error(`“${x}” is no span of days`);
    return Array.from({ length: days + 1 }, (_, i) => new Date(from + i * DAY_MS).toISOString().slice(0, 10));
  });
}

/** Does a value fit what a rule names: the value itself, a weekday or "weekend" of a date, or a span of dates. */
export function fits(value, wanted) {
  const v = low(value);
  return list(wanted).some((w) => {
    const x = low(w); if (x === v) return true;
    if (!DAY.test(v)) return false;
    const span = SPAN.exec(x.replace(/\s/g, "")); if (span) return v >= span[1] && v <= span[2];
    const d = weekday(v); return x === "weekend" ? d === "sat" || d === "sun" : /^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.test(x) && x.slice(0, 3) === d;
  });
}

const product = (entries) => entries.reduce((all, [k, vs]) => all.flatMap((o) => vs.map((v) => ({ ...o, [k]: v }))), [{}]);

function thingsOf(put) {
  return list(put).flatMap(({ times, pairs, as = ["Home", "Away"], ...fields }) => {
    const span = times === undefined ? null : list(times).map(Number);
    if (span && (span.length > 2 || span.some((n) => !Number.isInteger(n) || n < 0))) throw new Error("times is a whole number, or [least, most]");
    const all = product(Object.entries(fields).map(([k, v]) => [k, valuesOf(v)]));
    const two = pairs ? pairs.flatMap((a, i) => pairs.slice(i + 1).map((b) => ({ [as[0]]: String(a), [as[1]]: String(b) }))) : [{}];
    return all.flatMap((f) => two.map((p) => ({ fields: { ...f, ...p }, least: span?.[0] ?? null, most: span?.[1] ?? span?.[0] ?? null })));
  });
}

const KINDS = ["only", "never", "after", "free", "row", "together", "apart", "most", "least"];
function checked(rule, n, fields, dims) {
  const bad = (why) => { throw new Error(`rule ${n}: ${why}`); };
  if (!rule || typeof rule !== "object" || !KINDS.some((k) => rule[k] !== undefined)) bad(`needs one of ${KINDS.join(", ")}`);
  const known = (names, among, what) => names.forEach((x) => { if (!among.has(x)) bad(`“${x}” is no ${what} (there are ${[...among].join(", ")})`); });
  known(list(rule.each ?? []).flatMap((f) => f.split("|")), fields, "field of the things in put");
  known(list(rule.in ?? []), dims, "slot"); if (rule.by !== undefined) known([rule.by], dims, "slot");
  const both = new Set([...fields, ...dims]);
  for (const k of ["if", "unless", "where", "only", "never", "after"]) if (rule[k] !== undefined) {
    if (!rule[k] || typeof rule[k] !== "object" || Array.isArray(rule[k])) bad(`${k} is {name: value}`);
    known(Object.keys(rule[k]).flatMap((f) => f.split("|")), k === "only" || k === "never" || k === "after" ? dims : both, "field or slot");
  }
  if ((rule.after || rule.row || rule.free) && !rule.by) bad("by is missing: the slot that is counted along, such as Day");
  if (rule.after && !rule.never) bad("after needs never: what must not follow");
  return rule;
}

/** The spec of the tool made ready: slots, things, rules; every name checked. */
export function modelOf({ slots, put, rules = [], holds = 1, fill = false }) {
  if (!slots || typeof slots !== "object" || Array.isArray(slots) || !Object.keys(slots).length) throw new Error("slots is {Day: [...], Lesson: [...]}");
  const dims = Object.entries(slots).map(([name, v]) => ({ name, values: valuesOf(v) }));
  if (dims.reduce((n, d) => n * d.values.length, 1) > MOST_SLOTS) throw new Error(`more than ${MOST_SLOTS} slots`);
  const things = thingsOf(put ?? []); if (!things.length) throw new Error("put is the list of what goes into the slots");
  const places = product(dims.map((d) => [d.name, d.values])), fields = new Set(things.flatMap((t) => Object.keys(t.fields)));
  for (const d of dims) if (fields.has(d.name)) throw new Error(`“${d.name}” is a slot and a field of put: only one of them`);
  if (!Number.isInteger(holds) || holds < 1) throw new Error("holds is how many go into one slot");
  const filled = fill || things.some((t) => t.most !== t.least), units = filled ? places.length * holds : things.reduce((n, t) => n + (t.least ?? 1), 0);
  if (units > MOST_THINGS || things.length * places.length > MOST_CELLS) throw new Error("too much for one plan: divide it");
  if (!filled && units > places.length * holds) throw new Error(`${units} things do not fit into ${places.length * holds} places`);
  const names = new Set(dims.map((d) => d.name));
  return { dims, places, things, fields, holds, filled, units, rules: list(rules).map((r, i) => checked(r, i + 1, fields, names)) };
}

/** Rows of days, weeks or whatever is asked to be free: "weekend" or lists of values; as lists of positions. */
export function blocksOf(rule, dim) {
  if (low(rule.free) !== "weekend") return list(rule.free).map((g) => dim.values.map((v, i) => (fits(v, g) ? i : -1)).filter((i) => i >= 0)).filter((g) => g.length);
  const out = [];
  dim.values.forEach((v, i) => { if (DAY.test(v) && weekday(v) === "sat" && DAY.test(dim.values[i + 1] ?? "")) out.push([i, i + 1]); });
  return out;
}

/** Does a thing in a place meet {Field: value, Slot: value}? "Home|Away" is met by either of the two. */
export const meets = (thing, place, wanted) => Object.entries(wanted ?? {}).every(([k, w]) => k.split("|").some((f) => fits(thing.fields[f] ?? place[f] ?? "", w)));
export const concerned = (rule, thing, place) => meets(thing, place, rule.if) && !(rule.unless && meets(thing, place, rule.unless)) && meets(thing, place, rule.where);
/** Who a rule counts for: "Home|Away" counts a match for both teams. */
export const keysOf = (rule, thing) => list(rule.each ?? []).reduce((all, f) => all.flatMap((a) => f.split("|").map((x) => `${a}${a && " "}${thing.fields[x] ?? ""}`)), [""]);
export const pairsOf = (groups, all) => list(groups).flatMap((g) => (all ? g.flatMap((a, i) => g.slice(i + 1).map((b) => [a, b])) : g.slice(1).map((b, i) => [g[i], b])));
export const named = (thing, name) => Object.values(thing.fields).some((v) => low(v) === low(name));
