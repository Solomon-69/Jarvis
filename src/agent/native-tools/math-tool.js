// Exact arithmetic for the planner: a model adds up a column of prices wrongly now and then, this never does.
import { plainKind, plainlyOther } from "./spend-kinds.js";
import { evaluate } from "../math.js";

export const MATH_HELP = "Add up amounts found in notes or files: put every one in items, with kind as its own text says (a restaurant is food), also those not asked for; kind beside items is the one asked for, and only those are added. Or: "+
  "Work out a sum exactly: numbers with + - * / and brackets, such as 310.50+1025+310. Not for a sum the user wants shown in Calculator.";
export const MATH_PROPERTIES = {
  items: { type: "array", items: { type: "object", properties: { what: { type: "string" }, kind: { type: "string" }, amount: { type: "number" } }, required: ["what", "kind", "amount"] } },
  kind: { type: "string", description: "with items: the kind asked for; leave out for all of them" },
  expression: { type: "string", description: "The sum, digits only, no currency signs" },
};

export function runMath({ expression, items, kind } = {}) {
  if (Array.isArray(items) && items.length) return addUp(items, kind);
  const e = String(expression ?? "").replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[\s=€$£]/g, "").replace(/×/g, "*").replace(/÷/g, "/");
  const v = /^[-\d.+*/()]+$/.test(e) && /\d/.test(e) ? inner(e) : null;
  return { text: v === null ? `error: "${expression}" is not a sum of numbers with + - * / and brackets` : `ok: ${v}` };
}

// The kinds are named by the model, item by item: a dinner is then seen to be food before it is counted as travel.
let doubted = "";
function addUp(items, kind) {
  let list = items.map((x) => ({ what: String(x?.what ?? ""), kind: String(x?.kind ?? "").trim().toLowerCase(), amount: Number(String(x?.amount ?? "").replace(/[^\d.-]/g, "")) }));
  if (list.some((x) => !Number.isFinite(x.amount))) return { text: "error: every item needs an amount as a number" };
  const want = String(kind ?? "").trim().toLowerCase();
  list = list.map((x) => (x.kind === want && plainlyOther(x.what, want) ? { ...x, kind: plainKind(x.what) } : x));
  const in_ = list.filter((x) => !want || want === "all" || x.kind === want), out = list.filter((x) => !in_.includes(x));
  if (!in_.length) return { text: `error: no item is of the kind ${want}; the kinds are ${[...new Set(list.map((x) => x.kind))].join(", ")}` };
  // All of one kind, as asked: a hurried model names a dinner "travel" too. It looks at each once more; the same answer again counts.
  const same = JSON.stringify([want, list]);
  if (want && want !== "all" && list.length > 1 && !out.length && doubted !== same) {
    doubted = same;
    return { text: `error: not added yet. You called all of these ${want}: ${list.map((x) => x.what).join(", ")}. Check each against its text and call calculate again with the right kind for each one.` };
  }
  doubted = "";
  const total = inner(in_.map((x) => (x.amount < 0 ? `(0${x.amount})` : x.amount)).join("+"));
  return { text: `ok: ${total}${want ? ` for ${want}` : ""} (${in_.map((x) => `${x.what} ${x.amount}`).join(", ")})${out.length ? `; left out: ${out.map((x) => `${x.what} ${x.amount}, ${x.kind}`).join("; ")}` : ""}` };
}

// evaluate() knows no brackets: the innermost ones are worked out first.
function inner(e) {
  for (let i = 0; i < 40; i++) {
    const m = /\(([^()]+)\)/.exec(e);
    if (!m) return e.includes("(") || e.includes(")") ? null : evaluate(e);
    const v = evaluate(m[1]);
    if (v === null) return null;
    e = e.slice(0, m.index) + v + e.slice(m.index + m[0].length);
  }
  return null;
}
