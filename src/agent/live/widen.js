// Several things to open, though "open" is said once.
import { asks } from "./split.js";

const opens = (plan, text) => plan(text, {})?.calls.every((c) => c.name === "show_app");

// "Open Font Book, then System Settings": two apps, though "open" is said once.
// "Open Notes calendar and Safari": the commas are not always heard. Known names in a row are names of their own.
function apart(names, verb, plan) {
  return names.flatMap((n) => {
    const w = n.split(/\s+/), out = [], good = (x) => opens(plan, `${verb}${x}`);
    if (w.length < 2 || w.length > 6 || good(n)) return [n];
    for (let i = 0; i < w.length;) { let k = Math.min(3, w.length - i); while (k && !good(w.slice(i, i + k).join(" "))) k--; if (!k) return [n]; out.push(w.slice(i, i + k).join(" ")); i += k; }
    return out;
  });
}

export function widen(list, plan) {
  return list.flatMap((p) => {
    const m = /^(\W*(?:please )?(?:open|launch|start) )(.+)$/i.exec(p.text), names = m && apart(m[2].split(/\s*(?:,\s*(?:and then|and|then)?|\b(?:and then|and|then)\b)\s+/i).map((s) => s.trim()), m[1], plan);
    if (!m || names.length < 2) return [p];
    const all = names.map((n, i) => ({ ...p, text: `${m[1]}${n}`.trim(), over: p.over || i < names.length - 1 })), last = all.at(-1);
    if (!all.slice(0, -1).every((x) => opens(plan, x.text))) return [p];
    if (opens(plan, last.text)) return all;
    const own = { ...last, text: names.at(-1) }; // "… and send the draft": a request of its own, not one more thing to open
    return asks(own.text) || !last.over ? [...all.slice(0, -1), own] : [p];
  });
}
