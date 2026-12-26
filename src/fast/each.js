// One thing after another is shown in the same place, and each belongs somewhere: words seen before or not, cards for two piles, a row of
// questions with the same two answers. What is there is read, what belongs to it is pressed, the next one is awaited; nobody is asked in between.
const MOST = 500, NEXT_MS = 700, EMPTY = 3;
// What cannot be taken back is never pressed again and again by a rule: that is decided one by one.
const NO_WAY_BACK = /\b(?:send|post|submit|publish|share|reply|delete|remove|buy|pay|order|book|confirm|erase|empty|unsubscribe|move to (?:trash|bin)|envoyer|publier|supprimer|acheter|payer|enviar|eliminar|senden|löschen|kaufen)\b/i;
const plain = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

/** Which rule fits the text: words first ("red|blue"), then seen or new, then else. Null when none does. */
export function ruleFor(text, seen, rules) {
  const t = ` ${plain(text)} `;
  for (const k of Object.keys(rules)) if (!/^(?:seen|new|else)$/.test(k) && k.split("|").some((w) => plain(w) && t.includes(` ${plain(w)} `))) return k;
  const old = seen.has(plain(text)) ? "seen" : "new";
  return old in rules ? old : "else" in rules ? "else" : null;
}

/** {each: [x, y, width, height], press: {seen: "SEEN", new: "NEW"}, times: 100}. */
export async function each(x, app, step, { signal, target, on }) {
  if (typeof x.watch !== "function") throw new Error("each is not available here: look and press one by one");
  const area = step.each, rules = step.press;
  if (!Array.isArray(area) || area.length !== 4 || !area.every(Number.isFinite)) throw new Error("each needs an area of the last picture where the words are shown: [x, y, width, height]");
  if (!rules || typeof rules !== "object" || Array.isArray(rules) || !Object.keys(rules).length) throw new Error('each needs what to press for what is shown, for example press: {"seen": "SEEN", "new": "NEW"} or {"red|pink": [300, 500], "else": "Next"}');
  const risky = Object.values(rules).find((v) => typeof v === "string" && NO_WAY_BACK.test(v));
  if (risky) throw new Error(`"${risky}" is not pressed by a rule: decide it one by one`);
  const times = Math.min(Math.max(1, Number(step.times) || 100), MOST), seen = new Set(), places = new Map(), count = {};
  let empty = 0, n = 0, last = "";
  const report = (why) => `${n} done (${Object.entries(count).map(([k, v]) => `${k}: ${v}`).join(", ") || "none"})${why ? `; ${why}` : ""}`;
  while (n < times) {
    if (signal?.aborted) throw new Error(`interrupted after ${report()}`);
    const r = await x.watch(app, { area, read: n || empty ? "next" : "now", waitMs: NEXT_MS });
    if (!plain(r.text)) { if (++empty >= EMPTY) return report("nothing to read there any more: look"); continue; }
    empty = 0;
    const rule = ruleFor(r.text, seen, rules);
    if (!rule) return report(`no rule for "${r.text.slice(0, 80)}"`);
    let at = places.get(rule);
    if (at === undefined) {
      try { at = point(rules[rule]) ? rules[rule] : await target(rules[rule]); } catch (e) { return report(`"${rules[rule]}" cannot be found: ${e.message}`); }
      places.set(rule, at);
    }
    seen.add(plain(r.text)); last = r.text;
    await on("click", Array.isArray(at) ? at : null, null, Array.isArray(at) ? undefined : String(rules[rule]));
    try { await x.click(app, at); } catch (e) { return report(`then "${rules[rule]}" was not there any more, at "${last.slice(0, 60)}": look`); }
    count[rule] = (count[rule] ?? 0) + 1; n++;
  }
  return report(`the last one was "${last.slice(0, 60)}"`);
}
