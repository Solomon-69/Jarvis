// Puts what the user asked Jarvis to remember to work, in Jarvis's own code. A task that goes to a place with a rule gets the rule as its
// first step: done at once by Jarvis when it is a plain press (native-tools/first-rule.js), else given to the agent, whose answer is held
// back until the rule was done. The agent is never trusted to think of it.
import { systemPlan } from "./instant-system.js";
import { loosePlan } from "./instant-loose.js";
import { remembered } from "./native-tools/remember.js";
import { pressName } from "./native-tools/first-rule.js";
import { placeOfRule } from "./rule-places.js";
import { siteAddress } from "./live/sites.js";
import { keepWords, mainWords, names, placeRule } from "./kept-words.js";

const squash = (s) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[\\s._-]*");
const SAME_VISIT_MS = 4 * 60_000;
const visits = new Map(); // place -> when a task was last there

export const placeRules = (lines = remembered()) => lines.map((l) => placeRule(l)).filter((r) => r?.key);

const going = (key) => new RegExp(`\\b(?:go|get|open|visit|launch|start|bring up|pull up|load|head|jump|switch|take me|show me|vais?|ouvre)\\b(?: \\w+){0,4}? ?(?:the |my )?${esc(key)}\\b`, "iu");
const there = (key) => new RegExp(`\\b(?:on|in|at|from|using|with|through|via|sur|dans)\\s+(?:the |my )?${esc(key)}\\b|\\b(?:search|check|use|browse)\\s+(?:the |my )?${esc(key)}\\b`, "iu");

/** The rules for the places this request goes to. Already there a moment ago, and not told to go again: none. */
export function rulesFor(said, { lines, now = Date.now(), seen = visits } = {}) {
  if (keepWords(said)) return [];
  return placeRules(lines).filter((r) => {
    const goes = going(r.key).test(said), at = there(r.key).test(said);
    if (!goes && !at) return false;
    const fresh = now - (seen.get(r.key) ?? 0) > SAME_VISIT_MS;
    seen.set(r.key, now);
    return goes || fresh;
  });
}
export const forgetVisits = () => visits.clear();

export const rulesNote = (rules) => (rules?.length ? rules.map((r) => `[A rule the user set: every time on ${r.place}, the very first thing is: ${r.act}. Do that before anything else in this task, even if the request does not mention it; then do the request.]`).join("\n") : "");

const hostOf = (u) => { try { return new URL(/^\w+:/.test(u) ? u : `https://${u}`).host.replace(/^www\./, ""); } catch { return ""; } };
const isPlace = (key, args) => {
  const known = args?.url && siteAddress(key); // "Hacker News" lives at news.ycombinator.com
  if (known && hostOf(known) === hostOf(args.url)) return true;
  const k = squash(key), app = squash(args?.app);
  if (args?.url) { try { const host = squash(new URL(/^\w+:/.test(args.url) ? args.url : `https://${args.url}`).host); if (host.includes(k)) return true; } catch { /* not an address */ } }
  return app.length > 1 && (app === k || (k.length > 3 && app.endsWith(k)));
};

/** The rule for the place a part of a spoken sentence opens, as the call that follows it (live/plan.js); false when an agent has to do it. */
export function ruleCall(said, calls, lines) {
  const at = calls.find((c) => c.name === "open_app" || c.name === "web_go"), r = at && !keepWords(said) && placeRules(lines).find((x) => isPlace(x.key, at.args) && going(x.key).test(said));
  if (!r) return null;
  return pressName(r.act) || /https?:\/\//.test(r.act) ? { name: "first_rule", args: { act: r.act, place: r.place, kept: true, ...(at.args.url ? { site: true } : { app: at.args.app }) } } : false;
}

/** Something to keep, drop or list: answered by Jarvis itself. */
export function keepPlan(said) {
  const k = keepWords(said);
  if (!k || ("drop" in k && !k.drop)) return null;
  if (/^\W*always\b/i.test(said) && (systemPlan(said, () => null) ?? loosePlan(said))) return null; // "always show the menu bar": a setting of the Mac, done and not remembered (30 Dec 2026)
  if ("drop" in k && /^(?:it|that|this|about it)$/i.test(k.drop)) return null; // "forget it": not about a rule
  if ("drop" in k && !/^(?:everything|all|all of it)\b/i.test(k.drop) && !remembered().some((l) => names(l, k.drop))) return null;
  return { rounds: [[{ name: "remember", args: { said } }]], check: (t) => { const r = String(t.at(-1) ?? ""); return /^ok: /.test(r) ? { ok: true, text: r.slice(4) } : { ok: false }; } };
}

/** `plan` opens the place: the rule comes right after. null when Jarvis cannot do it alone. */
export function ruledPlan(plan, rules) {
  if (!rules?.length) return plan;
  const first = plan?.rounds?.[0]?.[0];
  if (rules.length > 1 || first?.name !== "open_app" || plan.rounds[0].length > 1 || !isPlace(rules[0].key, first.args)) return null;
  const [r] = rules, site = !!first.args.url;
  const rest = plan.rounds.slice(1);
  const known = site && placeOfRule(r.place, r.act); // straight there: the site's front page would only be passed through
  if (known) return { ...plan, rounds: [[{ ...first, args: { ...first.args, url: known } }], ...rest], check: (t) => { const done = plan.check(t); return done.ok && !rest.length ? { ok: true, text: `${r.place} is open, at ${pressName(r.act) ?? r.act}` } : done; } };
  return {
    ...plan,
    rounds: [plan.rounds[0], [{ name: "first_rule", args: { act: r.act, place: r.place, kept: true, ...(site ? { site: true } : { app: first.args.app }) } }], ...rest],
    check: (t) => { const done = plan.check([t[0], ...t.slice(2)]); return done.ok && !rest.length ? { ok: true, text: `${r.place} is open, ${String(t[1] ?? "").replace(/^ok: /, "")}` } : done; },
  };
}

/** Watches a run of an agent: which rules are still open, also for a place the agent went to by itself. */
export class RuleWatch {
  constructor(rules = [], lines) { this.open = [...(rules ?? [])]; this.all = placeRules(lines); this.known = new Set(this.open.map((r) => r.key)); this.asked = 0; }

  /** After a tool that worked; returns words for the agent when it has just come to a place with a rule. */
  saw(name, args = {}) {
    const steps = Array.isArray(args.steps) ? args.steps : [];
    const opened = [args, ...steps.map((s) => (typeof s?.open === "string" ? (/[./]/.test(s.open) ? { url: s.open } : { app: s.open }) : s?.open)), ...steps.map((s) => (s?.url ? { url: s.url } : null))].filter(Boolean);
    const did = JSON.stringify(args).toLowerCase();
    if (/^(?:act|open_app|press_named|mac|web)$/.test(name)) this.open = this.open.filter((r) => { const w = mainWords(r.act).filter((x) => !mainWords(r.place).includes(x)); return !(w.length ? w.some((x) => did.includes(x)) : name === "act"); });
    if (name !== "open_app" && !steps.length) return "";
    const fresh = this.all.filter((r) => !this.known.has(r.key) && opened.some((o) => isPlace(r.key, o)));
    for (const r of fresh) { this.known.add(r.key); this.open.push(r); visits.set(r.key, Date.now()); }
    return rulesNote(fresh);
  }

  /** The answer has to wait: what is still to do. Asked twice at most, for an agent that did it in another way. */
  missing() {
    if (!this.open.length || this.asked >= 2) return null;
    this.asked++;
    return `Not shown yet: the user's own rule was not followed. ${rulesNote(this.open)} Do it now, then answer again.`;
  }
}
