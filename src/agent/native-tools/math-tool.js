// Exact arithmetic for the planner: a model adds up a column of prices wrongly now and then, this never does.
import { evaluate } from "../math.js";

export const MATH_HELP = "Work out a sum exactly: numbers with + - * / and brackets, such as 310.50+1025+310. Always use it to add up amounts found in notes or files. Not for a sum the user wants shown in Calculator.";
export const MATH_PROPERTIES = { expression: { type: "string", description: "The sum, digits only, no currency signs" } };

export function runMath({ expression } = {}) {
  const e = String(expression ?? "").replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[\s=€$£]/g, "").replace(/×/g, "*").replace(/÷/g, "/");
  const v = /^[-\d.+*/()]+$/.test(e) && /\d/.test(e) ? inner(e) : null;
  return { text: v === null ? `error: "${expression}" is not a sum of numbers with + - * / and brackets` : `ok: ${v}` };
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
