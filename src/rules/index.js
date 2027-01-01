// Where the fixed rules (judge.js) meet the inputs. Each run carries {said, skipped}: the user's own words in it, and
// what the rules left out. It travels with the run's calls (AsyncLocalStorage), so every input path sees it and no tool
// argument can stand in for it. Executors are wrapped once, in guardInputs (src/executor/guard.js).
import { asksForChange, smallChange } from "./small-change.js";
import { ownYes, safeButton } from "./boxes.js";
import { isWorkingIn } from "./working.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { dirname } from "node:path";
import { knownHighRisk } from "../executor/highrisk.js";
import { chords } from "../fast/held.js";
import { asked, REPLY, SAID_NOTICE, SAID_REPLACE } from "./words.js";
import { judgeKey, judgePress, judgeType, RuleError, ruleText, runsCommands } from "./judge.js";

/** The items of a Window menu that only move or size the window: they touch nothing in the app, Claude's included. */
const WINDOW_ONLY = /^(?:fill|cent(?:er|re)|zoom|minimi[sz]e|(?:move|resize|tile).*|left|right|top|bottom|left & right|right & left|return to previous size|bring all to front|enter full ?screen|exit full ?screen|toggle full ?screen|remplir|centrer|r[ée]duire|agrandir|gauche|droite|llenar|centrar|minimizar)$/i;
const ofWindow = (path) => Array.isArray(path) && path.length > 1 && /^(?:window|fen[êe]tre|ventana|view|pr[ée]sentation)$/i.test(String(path[0])) && WINDOW_ONLY.test(String(path.at(-1)).trim());

export { RuleError, ruleText };
const store = new AsyncLocalStorage();
/** What a run hands its calls. `said` is the run's own growing list, so a correction counts at once. */
export const rulesOf = (said) => ({ said, skipped: [] });
export const withRules = (rules, fn) => (rules ? store.run(rules, fn) : fn());

function refuse(hit) {
  const run = store.getStore();
  if (run && !run.skipped.some((s) => s.what === hit.what)) run.skipped.push(hit);
  throw new RuleError(hit, { words: !!run });
}
const settle = (hit) => { if (hit) refuse(hit); };
const PRESSED = new Set(["AXButton", "AXLink", "AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXCheckBox"]);
/** The same run's rules when `fn` is started later, from elsewhere. */
export const keepRules = (fn) => { const rules = store.getStore(); return rules ? (...a) => store.run(rules, () => fn(...a)) : fn; };
const said = () => store.getStore()?.said ?? [];
/** The person's own words in this run: what a page, a file or an agent says is never among them. */
export const saidWords = () => [...said()];
const LAST_PRESS = new Set(["send", "pay", "destroy"]);
/** The user is still speaking: what sends, buys or deletes is ready, and waits for the end of the sentence. */
export async function whole(weighs) {
  const speaking = store.getStore()?.speaking;
  if (speaking?.open && await weighs()) await speaking.over;
}

/** Reads what an input would reach. Nothing readable there (a game, an old helper): the rules judge what is known. */
async function probe(x, app, target) {
  if (typeof x.probe !== "function") return {};
  try { return (await x.probe(app, target)) ?? {}; } catch { return {}; }
}

/** Checks one input method of an executor before it runs; throws RuleError. */
export async function checkInput(x, app, method, args) {
  let p = {};
  const saidNow = said;
  const judge = async (said = saidNow) => {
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
    if (method === "popupPress") { p = { bundle_id: args[0].app, app_name: args[0].name, window: args[0].title, dialog: args[0].text }; return judgePress({ ...p, bundle: args[0].app, role: "AXButton", labels: [args[1]], harmless: (args[0].kind === "system" && args[0].signer === "apple" && safeButton(args[0])?.button === args[1]) || ownYes(args[0], isWorkingIn)?.button === args[1] }, said()); }
    if (method === "clickText") return judgePress({ labels: [args[0]], bundle: app }, said());
    if (method === "menu" && ofWindow(args[0])) return null;
    if (method === "menu") return judgePress({ labels: [String((args[0] ?? []).at(-1) ?? "")], role: "AXMenuItem", bundle: app }, said());
    if (method === "key") { p = await probe(x, app); return judgeKey(args[0], p, said(), app); }
    // Several keys at once: only the first may be one that depends on what has the focus (fast/steps.js cuts the row there).
    if (method === "keys") { p = await probe(x, app); return (args[0] ?? []).map((k) => judgeKey(k, p, said(), app)).find(Boolean) ?? null; }
    if (method === "holdKeys" || method === "keysDown") { // held together they work as one: cmd and q is cmd+q
      p = await probe(x, app);
      if (method === "keysDown") x.heldNow = [...new Set([...(x.holding ? x.heldNow ?? [] : []), ...args[0]])];
      const keys = [...(x.holding ? x.heldNow ?? [] : []), ...(method === "keysDown" ? args[0] : args[0].map((h) => h.key).filter(Boolean))];
      return chords([...new Set(keys)]).map((k) => judgeKey(k, p, said(), app)).find(Boolean) ?? null;
    }
    if (method === "type") { p = await probe(x, app); return judgeType(String(args[0] ?? ""), p, said(), app); }
    return null;
  };
  await whole(async () => LAST_PRESS.has((await judge(() => []))?.rule));
  settle(await judge());
}

/** A web element found by a word: judged by its own label, which may say more than the word did. */
export const checkLabel = (app, label, site) => settle(judgePress({ labels: [label], role: "AXButton", bundle: app, site }, said()));
// Files that run by themselves later: login items, and what a shell or an AI tool reads as it starts. They count as scripts.
const STARTS = /\/Library\/(?:Launch(?:Agents|Daemons)|StartupItems|Input Methods|Application Scripts|Services)\/|\/\.[^/]+(?:\/|$)/i;
/** Before a tool writes a file whose words come from an AI. */
export const checkWrite = (file) => { if (STARTS.test(String(file))) refuse({ rule: "blocked", how: "never", what: `writing ${file}` }); };
/** A tool that writes over a different file: only when the person's own words ask for it. */
/** Whether the person's words are about a notification: only then Notification Centre is opened to look for it. */
export const aboutNotifications = () => asked(said(), SAID_NOTICE);
/** The person's own words in this task, for tools that go by them. */
export const heardText = () => { const w = said(); return Array.isArray(w) ? w.join(" ") : String(w ?? ""); };
export const replaceAsked = () => asked(said(), SAID_REPLACE);
/** `old` and `next`: what the file says and what it would say; a small correction that was asked for is not writing over (small-change.js). */
export const checkReplace = (file, old, next) => { if (!asked(said(), SAID_REPLACE) && !(typeof old === "string" && asksForChange(said(), file) && smallChange(old, next, said()))) refuse({ rule: "replace", how: "words", what: `writing over ${file}` }); };

const SAID_NEW = /\b(?:new|another|fresh|nouveau|nouvel(?:le)?|nuev[oa]|neue[ns]?)\s+(?:[\p{L}-]+\s+){0,3}?(?:documents?|pages?|files?|notes?|texts?|lists?|letters?|tables?|fichiers?|textes?|dokumente?|documentos?|archivos?)\b/iu;
/** A new page was asked for: where its name is taken it gets a free one, and the one that is there stays as it is. */
export const newPageAsked = () => asked(said(), SAID_NEW) && !asked(said(), SAID_REPLACE);

/** The page was saved under another name in the same folder after all: nothing was left out, so the answer does not say so. */
export const savedBeside = (file) => {
  const run = store.getStore(), dir = dirname(String(file)) + "/";
  if (run?.skipped) run.skipped = run.skipped.filter((s) => !(s.rule === "replace" && s.what.startsWith(`writing over ${dir}`) && s.what !== `writing over ${file}` && !s.what.slice(`writing over ${dir}`.length).includes("/")));
};

/** Checks the words a model used to point at something (locate_click), which may be all there is to go by. */
export const checkDescription = (app, text) => settle(judgePress({ labels: [text], bundle: app }, said()));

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
  // Another way was taken for this one (a new note), and the answer tells of that.
  const list = (rules?.skipped ?? []).filter((s) => !(text && s.rule === "note"));
  if (!list.length || /\bleft out\b|\brules?\b/i.test(text ?? "")) return text;
  return `${text ? `${text.trim()}\n\n` : ""}Left out: ${list.map((s) => `${s.what} (${ruleText(s.rule)})`).join("; ")}.`;
}
