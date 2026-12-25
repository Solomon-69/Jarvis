// Where the fixed rules (judge.js) meet the inputs. Each run carries {said, skipped}: the user's own words in it, and
// what the rules left out. It travels with the run's calls (AsyncLocalStorage), so every input path sees it and no tool
// argument can stand in for it. Executors are wrapped once, in guardInputs (src/executor/guard.js).
import { AsyncLocalStorage } from "node:async_hooks";
import { knownHighRisk } from "../executor/highrisk.js";
import { logPopup } from "../agent/popup-log.js";
import { REPLY } from "./words.js";
import { judgeKey, judgePress, judgeType, RuleError, ruleText, runsCommands } from "./judge.js";

export { RuleError, ruleText };
const store = new AsyncLocalStorage();
/** What a run hands its calls. `said` is the run's own growing list, so a correction counts at once. `run` can ask the person. */
export const rulesOf = (said, run = null) => ({ said, skipped: [], run });
export const withRules = (rules, fn) => (rules ? store.run(rules, fn) : fn());

function refuse(hit, answer = "") {
  const run = store.getStore();
  if (run && !run.skipped.some((s) => s.what === hit.what)) run.skipped.push(hit);
  throw new RuleError(hit, { answer });
}
const PRESSED = new Set(["AXButton", "AXLink", "AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXCheckBox"]);
const BROWSER_WAIT_MS = 700; // Chrome and Firefox ignore a press in the first half second of their boxes
/** The same run's rules when `fn` is started later, from elsewhere. */
export const keepRules = (fn) => { const rules = store.getStore(); return rules ? (...a) => store.run(rules, () => fn(...a)) : fn; };
/** Lets the input through, asks the person, or throws. `again` reads the place anew after a yes: it must still be the same. */
async function settle(hit, { app, probe: p = {}, again = null, subject = async () => "", seen = {} } = {}) {
  if (!hit) return;
  const s = store.getStore();
  if (hit.how !== "ask" || !s?.run?.askPerson) refuse(hit);
  const about = await subject(), window = p.window, dialog = p.dialog;
  const how = await s.run.askPerson({ ...hit, app: p.app_name ?? app, window: p.window, dialog: [p.dialog, about].filter(Boolean).join("\n") });
  logPopup({ app: p.bundle_id ?? app, name: p.app_name, title: p.window, text: p.dialog }, { how: "ask", why: hit.rule, button: hit.button, result: `the person: ${how}` });
  if (how === "stopped") throw new Error("stopped while the person was asked");
  if (how !== "yes") refuse(hit, how);
  if (hit.rule === "allow") await new Promise((ok) => setTimeout(ok, BROWSER_WAIT_MS));
  if (again) { const now = await again(); if (now?.what !== hit.what || now?.rule !== hit.rule || (await subject()) !== about || (seen.window ?? "") !== (window ?? "") || (seen.dialog ?? "") !== (dialog ?? "")) throw new RuleError(hit, { answer: "changed" }); }
}
const said = () => store.getStore()?.said ?? [];

/** Reads what an input would reach. Nothing readable there (a game, an old helper): the rules judge what is known. */
async function probe(x, app, target) {
  if (typeof x.probe !== "function") return {};
  try { return (await x.probe(app, target)) ?? {}; } catch { return {}; }
}

/** In words, what would be sent or deleted: "old berths.txt, crew.txt and 3 more", or who a message goes to and its first words. */
async function subjectOf(x, app) {
  if (typeof x.subject !== "function") return "";
  const { selected = [], count = 0, text = "", to = [] } = (await x.subject(app)) ?? {};
  if (selected.length) return `${selected.join(", ")}${count > selected.length ? ` and ${count - selected.length} more` : ""}`;
  return [...to, text.trim()].filter(Boolean).join("\n");
}

/** Checks one input method of an executor before it runs; throws RuleError. */
export async function checkInput(x, app, method, args) {
  let p = {};
  const judge = async () => {
    if (method === "click" || method === "clickPoint") {
      p = await probe(x, app, method === "clickPoint" ? { global: args[0] } : args[0]);
      const option = args[1]?.option;
      if ((p.labels ?? []).some((l) => REPLY.test(l)) && typeof x.subject === "function") p.written = !!(await x.subject(app))?.text?.trim();
      return judgePress({ ...p, bundle: p.bundle_id ?? app, labels: [...(option ? [option] : []), ...(p.labels ?? [])] }, said());
    }
    // A drag that ends where it began is a click, and one that begins on a button and ends near it presses it too.
    if (method === "drag" || method === "dragPoints" || method === "drawFront") {
      for (const [from, to] of method === "drawFront" ? (args[0] ?? []).map((l) => [l[0], l.at(-1)]) : [[args[0], args[1]]]) {
        const near = !Array.isArray(from) || !Array.isArray(to) || (Math.abs(from[0] - to[0]) < 300 && Math.abs(from[1] - to[1]) < 60);
        for (const at of near ? [from, to] : [to]) {
          p = await probe(x, app, method === "dragPoints" ? { global: at } : at);
          const hit = PRESSED.has(p.role) || !near ? judgePress({ ...p, bundle: p.bundle_id ?? app }, said()) : null;
          if (hit) return hit;
        }
      }
      return null;
    }
    // A pop-up the helper read: it is pressed only while it is still the same one, so its own words are the place.
    if (method === "popupPress") { p = { bundle_id: args[0].app, app_name: args[0].name, window: args[0].title, dialog: args[0].text }; return judgePress({ ...p, bundle: args[0].app, role: "AXButton", labels: [args[1]] }, said()); }
    if (method === "clickText") return judgePress({ labels: [args[0]], bundle: app }, said());
    if (method === "menu") return judgePress({ labels: [String((args[0] ?? []).at(-1) ?? "")], role: "AXMenuItem", bundle: app }, said());
    if (method === "key") { p = await probe(x, app); return judgeKey(args[0], p, said(), app); }
    if (method === "type") { p = await probe(x, app); return judgeType(String(args[0] ?? ""), p, said(), app); }
    return null;
  };
  const first = await judge(), seen = {};
  await settle(first, { app, probe: p, again: async () => { const now = await judge(); Object.assign(seen, { window: p.window, dialog: p.dialog }); return now; }, seen, subject: () => subjectOf(x, app) });
}

/** A web element found by a word: judged by its own label, which may say more than the word did. */
export const checkLabel = (app, label) => settle(judgePress({ labels: [label], role: "AXButton", bundle: app }, said()), { app });
// Files that run by themselves later: login items, and what a shell or an AI tool reads as it starts.
const STARTS = /\/Library\/(?:Launch(?:Agents|Daemons)|StartupItems|Scripting ?Additions|Input Methods|Application Scripts|Services|QuickLook|PreferencePanes)\/|\/\.[^/]+(?:\/|$)/i;
/** Before a file is put somewhere by a tool: a place from which it would run by itself is asked about. */
export const checkPlace = async (file) => { if (STARTS.test(String(file))) await askBefore("install", `writing ${file}`, { app: "Finder", window: String(file), button: "Put it there" }); };

/** For a tool that does such a thing without a press (it writes over a file, say): asks the person, and throws unless they say yes. */
export const askBefore = (rule, what, { app = "", window = "", button } = {}) => settle({ rule, what, how: "ask", button }, { app, probe: { window } });

/** Checks the words a model used to point at something (locate_click), which may be all there is to go by. What is only to be asked
    about is asked at the press itself, with the real button. */
export const checkDescription = (app, text) => { const hit = judgePress({ labels: [text], bundle: app }, said()); if (hit && hit.how !== "ask") refuse(hit); };

/** Password managers and terminals are never opened, and neither is a file that would run commands. */
export function checkOpen(app, file) {
  const hit = knownHighRisk(app);
  if (hit && (hit.kind === "password" || hit.kind === "terminal")) refuse({ rule: "blocked", how: "never", what: `opening ${hit.name}` });
  if (runsCommands(file)) refuse({ rule: "blocked", how: "never", what: `opening ${String(file).split("/").pop()}` });
}

/** Password managers are not read either: what they show would go to the model. */
export function checkRead(app) {
  const hit = knownHighRisk(app);
  if (hit?.kind === "password") refuse({ rule: "password", how: "never", what: `reading ${hit.name}` });
}

/** The end of a run's answer: what the rules left out, when the answer does not say so itself. */
export function withSkipped(text, rules) {
  const list = rules?.skipped ?? [];
  if (!list.length || /\bleft out\b|\brules?\b/i.test(text ?? "")) return text;
  return `${text ? `${text.trim()}\n\n` : ""}Left out: ${list.map((s) => `${s.what} (${ruleText(s.rule)})`).join("; ")}.`;
}
