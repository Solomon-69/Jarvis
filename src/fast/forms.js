// A row of steps under a name of its own, written once and then used with other values: {as: "box", do: [{key: "r"}, {drag: {from: "$1",
// to: "$2"}}, {type: "$3"}]}, then {box: [[x, y], [x, y], "Fridge"]}. Writing out the same four steps for every object took most of the time
// of a drawing (26 Dec 2026: 76 of 119 s). Each use is a step of the call, so it begins as soon as it is written. The steps are put in full
// before anything looks at them: every rule sees them as if they had been written out.
const NAME = /^[a-z][a-z0-9_]{1,23}$/i, MOST = 40;
const TAKEN = new Set(["open", "app", "press", "click", "type", "into", "replace", "key", "keys", "hold", "ms", "keydown", "keyup", "repeat", "scroll", "drag", "save", "choose", "wait", "follow", "watch", "when", "each", "read", "draw", "shift", "menu", "search", "file", "again", "count", "button", "option", "times", "modifiers", "target", "locate_click", "write", "chart", "note", "icon", "as", "do", "front", "until", "say"]);

const fill = (v, values) => {
  if (typeof v === "string") {
    const whole = /^\$(\d)$/.exec(v);
    if (whole) return values[whole[1] - 1];
    return v.replace(/\$(\d)/g, (m, n) => (values[n - 1] === undefined ? m : String(values[n - 1])));
  }
  if (Array.isArray(v)) return v.map((x) => fill(x, values));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, values)]));
  return v;
};
const wants = (steps) => Math.max(0, ...[...JSON.stringify(steps).matchAll(/\$(\d)/g)].map((m) => Number(m[1])));

/** The steps `step` stands for: [step] itself, [] for a row just named, the filled-in row where one is used; { error } when it cannot be. */
export function unfold(step, forms) {
  if (!step || typeof step !== "object" || !forms) return { steps: [step] };
  if ("as" in step && "do" in step) {
    if (!NAME.test(step.as) || TAKEN.has(String(step.as).toLowerCase())) return { error: `“${step.as}” cannot be the name of a row of steps: take another word` };
    if (!Array.isArray(step.do) || !step.do.length || step.do.length > MOST) return { error: "do needs a list of steps" };
    forms.set(step.as, step.do);
    return { steps: [] };
  }
  const name = Object.keys(step).find((k) => forms.has(k));
  if (!name) return { steps: [step] };
  const row = forms.get(name), need = wants(row), given = step[name];
  const values = need === 1 && !(Array.isArray(given) && given.length === 1) ? [given] : Array.isArray(given) ? given : [given];
  if (values.length < need) return { error: `${name} needs ${need} values, not ${values.length}` };
  return { steps: row.map((s) => fill(s, values)) };
}
