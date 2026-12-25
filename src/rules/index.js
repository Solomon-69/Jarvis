// Where the fixed rules (judge.js) meet the inputs. Each run carries {said, skipped}: the user's own words in it, and
// what the rules left out. It travels with the run's calls (AsyncLocalStorage), so every input path sees it and no tool
// argument can stand in for it. Executors are wrapped once, in guardInputs (src/executor/guard.js).
import { AsyncLocalStorage } from "node:async_hooks";
import { knownHighRisk } from "../executor/highrisk.js";
import { judgeKey, judgePress, judgeType, RuleError, ruleText, runsCommands } from "./judge.js";

export { RuleError, ruleText };
const store = new AsyncLocalStorage();
/** What a run hands its calls. `said` is the run's own growing list, so a correction counts at once. */
export const rulesOf = (said) => ({ said, skipped: [] });
export const withRules = (rules, fn) => (rules ? store.run(rules, fn) : fn());

function refuse(hit) {
  if (!hit) return;
  const run = store.getStore();
  if (run && !run.skipped.some((s) => s.what === hit.what)) run.skipped.push(hit);
  throw new RuleError(hit, { words: !!run });
}
const said = () => store.getStore()?.said ?? [];

/** Reads what an input would reach. Nothing readable there (a game, an old helper): the rules judge what is known. */
async function probe(x, app, target) {
  if (typeof x.probe !== "function") return {};
  try { return (await x.probe(app, target)) ?? {}; } catch { return {}; }
}

/** Checks one input method of an executor before it runs; throws RuleError. */
export async function checkInput(x, app, method, args) {
  if (method === "click" || method === "clickPoint") {
    const p = await probe(x, app, method === "clickPoint" ? { global: args[0] } : args[0]);
    const option = args[1]?.option;
    refuse(judgePress({ ...p, bundle: p.bundle_id ?? app, labels: [...(option ? [option] : []), ...(p.labels ?? [])] }, said()));
  } else if (method === "clickText") {
    refuse(judgePress({ labels: [args[0]], bundle: app }, said()));
  } else if (method === "menu") {
    refuse(judgePress({ labels: [String((args[0] ?? []).at(-1) ?? "")], role: "AXMenuItem", bundle: app }, said()));
  } else if (method === "key") {
    refuse(judgeKey(args[0], await probe(x, app), said(), app));
  } else if (method === "type") {
    refuse(judgeType(String(args[0] ?? ""), await probe(x, app), said(), app));
  }
}

/** Checks the words a model used to point at something (locate_click), which may be all there is to go by. */
export const checkDescription = (app, text) => refuse(judgePress({ labels: [text], bundle: app }, said()));

/** Password managers and terminals are never opened, and neither is a file that would run commands. */
export function checkOpen(app, file) {
  const hit = knownHighRisk(app);
  if (hit && (hit.kind === "password" || hit.kind === "terminal")) refuse({ rule: "blocked", what: `opening ${hit.name}` });
  if (runsCommands(file)) refuse({ rule: "blocked", what: `opening ${String(file).split("/").pop()}` });
}

/** Password managers are not read either: what they show would go to the model. */
export function checkRead(app) {
  const hit = knownHighRisk(app);
  if (hit?.kind === "password") refuse({ rule: "password", what: `reading ${hit.name}` });
}

/** The end of a run's answer: what the rules left out, when the answer does not say so itself. */
export function withSkipped(text, rules) {
  const list = rules?.skipped ?? [];
  if (!list.length || /\bleft out\b|\brules?\b/i.test(text ?? "")) return text;
  return `${text ? `${text.trim()}\n\n` : ""}Left out: ${list.map((s) => `${s.what} (${ruleText(s.rule)})`).join("; ")}.`;
}
