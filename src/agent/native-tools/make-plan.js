// A timetable, rota, seating plan or list of matches as an Excel file, worked out here and not by Claude: it says what goes where and which rules count, the
// plan is found and checked in under a second (src/plans). Worked out in Claude's head it took 46 s, and a longer one could be wrong (28 Dec 2026).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { platform } from "../../platform/index.js";
import { broken } from "../../plans/check.js";
import { modelOf } from "../../plans/model.js";
import { solve } from "../../plans/solve.js";
import { runMakeTable } from "./make-table.js";
import { resolveHomePath } from "./sh.js";

const KEPT = 20, SHOWN = 8;
const SPEC = ["slots", "put", "rules", "holds", "fill", "show"];

export const PLAN_HELP = `Finds a plan that keeps many rules (timetable, duty plan, rota, seating, tournament) in a second and saves it as an Excel file. NEVER work such a plan out yourself: say what goes where and every rule, once.
slots: what there is to fill, in order: {Day: ["Mon", …], Lesson: [1, 2, 3], Room: [...]}; dates as "2027-02-01..2027-02-28". holds: how many go into one slot (1).
put: what goes in: [{Class: ["5A", "5B"], Subject: "Maths", Teacher: "Weber", times: 4}] (lists: one of each combination; times: how often, or [least, most]; with a range, or fill: true, every slot is filled). {pairs: ["A", "B", "C"]}: everybody against everybody, as Home and Away.
rules, each one object; if, unless and where narrow it down, weekday names and "weekend" fit dates:
{each: "Teacher", in: ["Day", "Lesson"], most: 1} counts: no teacher twice in one lesson (also least; each: ["Class", "Subject"]; in left out: in all; each: "Home|Away" for teams)
{if: {Subject: "Science"}, only: {Room: "Lab"}}; {if: {Teacher: "Silva"}, never: {Day: "Fri"}}; {unless: {Subject: "Science"}, never: {Room: "Lab"}}; {if: {"Home|Away": "Bears"}, never: {Round: 3}}
{each: "Person", by: "Date", after: {Shift: "night"}, never: {Shift: ["early", "night"]}} what must not follow on the next one
{each: "Person", by: "Date", free: "weekend", least: 1} or free: [["Mon", "Tue"], …]; {each: "Person", by: "Date", row: 5} at most 5 in a row
{together: [["Ivy", "Emma"], …]}; {apart: [["Ada", "Ugo"], …]} (in: ["Table"] when a slot has more parts)
show: {sheets: "Class", rows: "Lesson", columns: "Day", cell: "{Subject}, {Teacher}, {Room}"}; sheets and rows can be left out (without rows: below each other).
Example, a seating plan: {to: "~/Documents/Seats.xlsx", slots: {Table: [1, 2, 3]}, holds: 8, put: [{Guest: ["Ada", …]}], rules: [{together: [...]}], show: {columns: "Table", cell: "{Guest}"}}.
A later wish: only to and change: {rules: [the new ones], drop: [numbers of rules that no longer count], or slots, put, holds, show anew}; as little as possible moves.`;
export const PLAN_PROPERTIES = {
  to: { type: "string", description: "the new .xlsx" }, slots: { type: "object" }, holds: { type: "integer" }, put: { type: "array", items: { type: "object" } },
  rules: { type: "array", items: { type: "object" } }, fill: { type: "boolean" }, show: { type: "object" }, change: { type: "object" },
};

const plansFile = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "plans.json");
const load = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return {}; } };
function keep(file, to, entry) {
  const { [to]: _, ...rest } = load(file);
  try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(1 - KEPT), [to, entry]])), { mode: 0o600 }); return true; } catch { return false; }
}

const list = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const heading = (name, v) => (/^\d+$/.test(v) ? `${name} ${v}` : v);
const nameOf = (o) => JSON.stringify(o);

/** The plan as sheets of rows, the way `show` says. */
export function laidOut(model, plan, show = {}) {
  const dims = new Map(model.dims.map((d) => [d.name, d.values])), all = plan.map((p) => ({ ...model.things[p.thing].fields, ...model.places[p.place] }));
  const valuesFor = (n) => dims.get(n) ?? [...new Set(model.things.map((t) => t.fields[n]).filter((v) => v !== undefined))];
  const known = (n) => { if (!dims.has(n) && !model.fields.has(n)) throw new Error(`show: there is no “${n}”`); return n; };
  const cell = show.cell ?? [...model.fields].map((f) => `{${f}}`).join(", "); for (const m of cell.matchAll(/\{([^}]+)\}/g)) known(m[1]);
  const names = [...dims.keys()], columns = known(show.columns ?? names.at(-1)), rows = list(show.rows ?? (names.length > 1 && !show.columns ? names[0] : [])).map(known), sheets = show.sheets ? known(show.sheets) : null;
  const said = (x) => cell.replace(/\{([^}]+)\}/g, (_, k) => x[k] ?? ""), heads = valuesFor(columns);
  const sheet = (mine) => {
    const at = (x) => heads.indexOf(x[columns]);
    if (!rows.length) { const cols = heads.map((_, i) => mine.filter((x) => at(x) === i).map(said)); return [heads.map((v) => heading(columns, v)), ...Array.from({ length: Math.max(1, ...cols.map((c) => c.length)) }, (_, r) => cols.map((c) => c[r] ?? ""))]; }
    const left = rows.reduce((a, n) => a.flatMap((o) => valuesFor(n).map((v) => [...o, v])), [[]]), cells = new Map();
    for (const x of mine) { const k = `${rows.map((n) => x[n]).join("\n")}\t${at(x)}`; cells.set(k, [...(cells.get(k) ?? []), said(x)]); }
    return [[...rows, ...heads.map((v) => heading(columns, v))], ...left.map((l) => [...l, ...heads.map((_, i) => (cells.get(`${l.join("\n")}\t${i}`) ?? []).join("; "))])];
  };
  return sheets ? valuesFor(sheets).map((v) => ({ name: heading(sheets, v), rows: sheet(all.filter((x) => x[sheets] === v)) })) : [{ name: "Plan", rows: sheet(all) }];
}

/** The spec before with the change in it. Rules are counted from 1, as in the answer. */
function changed(spec, change) {
  const { rules = [], drop = [], ...anew } = change, odd = Object.keys(anew).filter((k) => !SPEC.includes(k)); if (odd.length) throw new Error(`change knows rules, drop, slots, put, holds, fill, show, not ${odd.join(", ")}`);
  const gone = new Set(list(drop).map(Number)); for (const n of gone) if (!spec.rules?.[n - 1]) throw new Error(`there is no rule ${n}`);
  return { ...spec, ...anew, slots: { ...spec.slots, ...anew.slots }, rules: [...(spec.rules ?? []).filter((_, i) => !gone.has(i + 1)), ...list(rules)] };
}
/** The old plan in the new model, by names; what is no longer there is left out. */
function carriedOver(before, model) {
  const at = (all) => new Map(all.map((x, i) => [nameOf(x), i])), t = at(model.things.map((x) => x.fields)), p = at(model.places);
  return before.map(([a, b]) => ({ thing: t.get(nameOf(a)), place: p.get(nameOf(b)) })).filter((x) => x.thing !== undefined && x.place !== undefined);
}

export async function runMakePlan(args = {}, { home = homedir(), signal, file = plansFile(), limitMs } = {}) {
  try {
    if (!args.to || !/\.xlsx$/i.test(args.to)) return { text: "error: to is the new file, ending in .xlsx" };
    const to = resolveHomePath(args.to, { home }), before = args.change ? load(file)[to] : null;
    if (args.change && (!before || !existsSync(to))) return { text: `error: no plan of mine is known for ${args.to}: give slots, put and rules in full, under another name if the file is there` };
    const spec = before ? changed(before.spec, args.change) : Object.fromEntries(SPEC.filter((k) => args[k] !== undefined).map((k) => [k, args[k]]));
    const model = modelOf(spec), old = before ? carriedOver(before.plan, model) : null;
    laidOut(model, [], spec.show); // a wrong name in show is told before the search
    const got = await solve(model, { old, signal, ...(limitMs && { limitMs }) }), wrong = broken(model, got.plan);
    if (wrong.length) return { text: `error: no plan that keeps every rule was found in ${(got.ms / 1000).toFixed(1)} s, nothing was saved. The nearest one still breaks: ${wrong.slice(0, SHOWN).join("; ")}${wrong.length > SHOWN ? `; and ${wrong.length - SHOWN} more` : ""}. Look whether a rule was put down wrongly; if not, tell the user which rules clash` };
    const sheets = laidOut(model, got.plan, spec.show), made = runMakeTable({ to: args.to, ...(sheets.length > 1 ? { sheets } : { rows: sheets[0].rows }) }, { home });
    if (/^error/.test(made.text)) return made;
    keep(file, to, { spec, plan: got.plan.map((x) => [model.things[x.thing].fields, model.places[x.place]]) });
    const kept = old ? carriedOver(before.plan, model).length : 0, seen = new Map(); for (const x of old ?? []) { const k = `${x.thing} ${x.place}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
    const now = old ? got.plan.filter((x) => { const k = `${x.thing} ${x.place}`, n = seen.get(k) ?? 0; if (n) seen.set(k, n - 1); return !n; }).map((x) => `${Object.values(model.things[x.thing].fields).join(" ")} now ${Object.values(model.places[x.place]).join(" ")}`) : [];
    return { text: `${made.text}. ${got.plan.length} placed; every rule was counted again afterwards and is kept (${model.rules.length} rules)${old ? `. ${kept} were there before, ${now.length} changed: ${now.slice(0, SHOWN).join("; ")}${now.length > SHOWN ? "; …" : ""}` : ""}` };
  } catch (e) { return { text: `error: ${e.message}` }; }
}

const PLAN = /\b(?:time ?tables?|rotas?|rosters?|seating|duty (?:plan|list)|(?:shift|duty|seating|watering|cleaning|tournament|match|training|lesson|course|work|cooking|room|driving) (?:plan|schedule)s?|who (?:sits|plays|works) (?:where|when|with|against))\b|stundenplan|dienstplan|sitzplan|emploi du temps|plan de table|horario/i;
const MAKES = /\b(?:make|create|write|plan|draw up|work out|find|do|build|set up|prepare|put together|need|want|mach|erstell|fais|haz)\b/i;
/** Requests for such a plan get these instructions along with them: asking for them first would cost a wait. */
export const planHint = (said) => (PLAN.test(said) && MAKES.test(said) ? `<how topic="plan">\nonly when it is about finding who or what goes where by rules: own {topic: "plan", args: {…}}. ${PLAN_HELP}\n</how>` : "");
