// Saved routines: a job that Claude did once, done again without Claude. The steps that worked are kept with the words that asked for them
// (~/.local/state/jarvis/routines.json, on this Mac only); the same words later run the same steps at once. Every step still goes through
// the usual tools, rules and checks. When a step fails, or the end does not look as it did the first time, the job goes to Claude as if
// nothing had been saved, and the new way replaces the old one.
// Never saved, because the same steps would be wrong the next time: questions, anything about now or the newest, what was typed after
// reading it on the screen, and whatever sends, buys, pays or deletes.
// Kept only when the sentence was surely heard right and has been right before (routine-names.js): after the first time there is no more than two
// check sums (routines-once.json), so a sentence heard wrong is not written down anywhere.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { frontApp } from "../executor/pen.js";
import { fastAct } from "../fast/plan.js";
import { readLine } from "../fast/slim.js";
import { View } from "../fast/view.js";
import { platform } from "../platform/index.js";
import { SAID_PLAY } from "../rules/words.js";
import { fromToday, heardRight, lasting, loose, placed, secret, singles } from "./routine-names.js";
import { isOff } from "./switches.js";

const KEEP = 400, MAX_STEPS = 40, FAILS = 2;
const FILE = (name = "routines") => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), `${name}.json`);
let all = null, once = null;
const read = (name) => { try { return JSON.parse(readFileSync(FILE(name), "utf8")); } catch { return {}; } };
/** Rows from before a rule was made stricter count only as far as they keep it: right more than once, surely heard right, and no single page or file in a step. */
const holds = ([key, r]) => (r.right ?? (r.used && heardRight(key, { spoken: true }) ? 2 : 1)) > 1 && mayKeep(key) && !fromToday(r.calls) && !r.calls.some(([name, args]) => placed(args.steps) || singles(name, args, key));
const load = () => (all ??= Object.fromEntries(Object.entries(read()).filter(holds)));
const newest = (rows) => Object.fromEntries(Object.entries(rows).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP));
function write(name, rows) {
  try {
    mkdirSync(join(FILE(), ".."), { recursive: true });
    writeFileSync(`${FILE(name)}.tmp`, JSON.stringify(rows), { mode: 0o600 });
    renameSync(`${FILE(name)}.tmp`, FILE(name));
  } catch { /* kept in memory only */ }
}
const store = () => { all = newest(all); write("routines", all); };
const sum = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 24);
/** The same sentence has been right with the same steps before. The first time only that is noted, as check sums. */
function rightBefore(key, calls, now) {
  once ??= read("routines-once");
  const k = sum(key), c = sum(calls), was = once[k]?.calls === c;
  if (was) delete once[k]; else once[k] = { calls: c, at: now };
  once = newest(once); write("routines-once", once);
  return was;
}
export const forgetRoutines = (key) => { load(); if (key) delete all[key]; else { all = {}; once = {}; write("routines-once", once); } store(); };
export const reloadRoutines = () => { all = null; once = null; };

/** The words without what changes nothing: case, politeness, full stops. */
export const keyOf = (words) => String(words).toLowerCase().normalize("NFC").replace(/[“”"’'`.,!?;:]+/g, " ").replace(/(?<=\S)\s+(?:u+h+m*|u+m+|erm+)(?=\s)/g, "")
  .replace(/^\s*(?:(?:hey|ok|okay|jarvis|please|can you|could you|would you|will you|now|just)\s+)+/, "").replace(/\s+(?:please|for me|now|thanks|thank you)\s*$/, "").replace(/\s+/g, " ").trim();

const QUESTION = /^(?:what|which|who|whose|when|where|why|how|is|are|do|does|did|was|were|tell|read|summari[sz]e|compare|check|explain|list|quel|quelle|qui|quand|comment|combien|que|cual)\b|\b(?:what|which|who|how (?:many|much|long|big))\b/;
const CHANGING = /\b(?:today|tonight|tomorrow|yesterday|now|current|currently|latest|newest|last|recent|recently|next|top|trending|weather|forecast|price|prices|news|headline|headlines|unread|new (?:mail|messages?|emails?)|aujourd hui|demain|hier|dernier|derniere)\b/;
const ONCE = /\b(?:send|reply|post|publish|submit|share|text|message|email|call|facetime|buy|order|pay|purchase|checkout|book|delete|remove|erase|bin|trash|empty|cancel|unsubscribe|envoie|envoyer|supprime|supprimer|achete|payer)\b/;
const POINTS = /\b(?:this|that|it|these|those|them|here|ce|cette|ceci|cela)\b/;
// "Start the aim trainer again" was kept as one press on "Try again" (27 Dec 2026), and from then on nobody played: a game goes another way every
// time, and "once more" means whatever was done just before.
const BEFORE = /\b(?:again|once more|one more time|another (?:one|go|round|time)|the same(?: thing)?|continue|carry on|keep going|encore|otra vez|de nuevo)\b/;
export const mayKeep = (key) => key.split(" ").length > 1 && key.length < 300 && !QUESTION.test(key) && !CHANGING.test(key) && !ONCE.test(key) && !SAID_PLAY.test(key) && !BEFORE.test(key);

/** Numbers of elements change with every window; the name is what stays. Null when a step cannot be said by name. */
export function byName(step, tree) {
  const out = { ...step };
  for (const k of ["click", "into"]) {
    const v = out[k];
    if (v === undefined || (typeof v === "string" && !/^\d+$/.test(v))) continue;
    if (Array.isArray(v) || !tree) return null;
    const els = String(tree).split("\n").map(readLine).filter(Boolean), e = els.find((x) => x.n === Number(v)), name = e?.name?.trim();
    if (!name || name.length > 80 || els.filter((x) => x.name?.trim().toLowerCase() === name.toLowerCase() && !/text|group/.test(x.role)).length !== 1) return null;
    out[k] = name;
  }
  for (const k of ["drag", "scroll", "shift"]) if (out[k] && JSON.stringify(out[k]).match(/"(?:target|from|to)":\s*\d/)) return null;
  return out.draw || placed(out) ? null : out;
}
const LOOKS = new Set(["observe", "check_dates", "calculate"]);
const typed = (steps) => steps.flatMap((s) => [s.type, s.search].filter((v) => typeof v === "string"));
// Text that a tool writes. Unless the person said it, it was read or made up for this one time: a list of costs is another one tomorrow.
const WRITES = ["text", "rows", "add_rows", "cells", "body", "content", "notes"];
const leaves = (v) => (v && typeof v === "object" ? Object.values(v).flatMap(leaves) : v === undefined || typeof v === "boolean" ? [] : [String(v)]);
const OTHER_WAY = /\b(?:there (?:was|is|were|are) (?:no|nothing)|had no|could ?n.t|was ?n.t|nothing (?:is|was)|already)\b/i; // the job was not there this time, or was done
const LONG = 60;
const plain = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Off by config (agent.routines: false), and in the unit tests, which must not write to the person's own file. */
// A test run has rules of its own ("call it Jarvis Test"): what it does is no way to do the job for the person.
const off = (run) => !!run.context?.suite || run.rt?.cfg?.agent?.routines === false || isOff("OPENSKYDIVE_ROUTINES");

/** One call that worked, kept for the routine; anything that cannot be repeated spoils it. */
export function note(run, name, args, result, before) {
  const t = (run.trail ??= { calls: [], looked: false, spoiled: "", front: null });
  if (name === "reply" || t.spoiled) return;
  if (LOOKS.has(name)) { t.looked = true; return; }
  if (result?.isError) { t.spoiled = "a step failed"; return; }
  const { say, ...rest } = args;
  const known = plain(run.said.join(" ")), isNew = (w) => !known.includes(plain(w));
  if (name === "system_popup") { t.spoiled = "another box asks something else"; return; }
  if (name !== "act") {
    if (WRITES.some((k) => leaves(args[k]).some(isNew))) { t.spoiled = "it writes text of this one time"; return; }
    if (singles(name, rest, run.said)) { t.spoiled = "it names one page or file"; return; }
    t.calls.push([name, rest]); return;
  }
  let moved = false; // the numbers belong to the window that was read, not to one opened on the way
  const steps = (args.steps ?? []).map((s) => {
    const { press, ...o } = s;
    if ("open" in s || s.app) moved = true;
    return byName(press === undefined ? o : { click: press, ...o }, moved ? null : before);
  });
  if (!steps.length) return;
  if (steps.includes(null)) { t.spoiled = "a step has no name"; return; }
  if (typed(steps).some((w) => isNew(w) && (t.looked || w.length > LONG || /[\d@€$£]/.test(w)))) { t.spoiled = "it types what it read"; return; }
  if (steps.some((s) => s.look_up)) { t.spoiled = "it looks something up"; return; }
  if (steps.some(secret)) { t.spoiled = "it types a secret"; return; }
  if (singles(name, { steps }, run.said, before)) { t.spoiled = "it names one page or file"; return; }
  t.calls.push([name, { ...rest, steps }]);
}

/** What was done, without what else was seen that day ("…; a pop-up is still waiting"). */
const firstPart = (s) => { const t = String(s).split(/;\s|\n|(?<=[.!])\s/)[0].trim().slice(0, 200); return /[.!]$/.test(t) ? t : `${t}.`; };

/** After a job that worked: is it one to keep? Returns the row, or null with the reason in the log. */
export function keep(run, answer, now = Date.now()) {
  const t = run.trail, key = keyOf(run.instruction);
  if (off(run) || !t || run.replayed || run.said.length > 1 || !t.calls.length) return null;
  const digits = (String(answer).match(/\d+/g) ?? []).filter((n) => !run.instruction.includes(n)); // the answer tells what was found
  const size = t.calls.reduce((n, [, a]) => n + (a.steps?.length ?? 1), 0);
  const why = !mayKeep(key) ? "of its kind" : fromToday(t.calls) ? "its steps count from today" : t.spoiled || (digits.length ? "its answer changes" : OTHER_WAY.test(answer) ? "it went another way" : size > MAX_STEPS ? "too long" : POINTS.test(key) && t.calls.some(([n]) => n !== "act") ? "it points at something" : !heardRight(run.instruction, { spoken: run.stages?.heard > 0 || !!run.speak, apps: t.calls.map(([, a]) => a.app).filter(Boolean) }) ? "perhaps heard wrong" : "");
  if (why) { run.rt?.log?.(`routine not kept: ${why}`); return null; }
  const had = load()[key];
  if (had && sum(had.calls) !== sum(t.calls)) { delete all[key]; store(); } // it was done another way: that one has to be right twice as well
  if (!all[key] && !rightBefore(key, t.calls, now)) { run.rt?.log?.("routine: right for the first time, kept when it is again"); return null; }
  all[key] = { right: 2, calls: t.calls, answer: lasting(firstPart(answer), key, t.calls), front: POINTS.test(key) ? t.front : null, at: now, ms: now - run.stats.started, used: 0, fails: 0 };
  store();
  run.rt?.log?.(`routine kept: ${size} steps`);
  return all[key];
}

/** The saved job these words ask for: said the same way, or with the same words in another order, when only one job is meant by them. */
function savedKey(words) {
  const key = keyOf(words), rows = load(), bag = rows[key] ? null : loose(key);
  if (!bag) return key;
  const same = Object.keys(rows).filter((k) => loose(k) === bag);
  return same.length === 1 ? same[0] : key;
}

/** Does a saved routine take these words now? */
export function routineFor(words, front) {
  const key = savedKey(words), r = mayKeep(key) ? load()[key] : null; // a row from before a rule was made stricter is not used either
  return r && (!r.front || r.front === front) ? { key, ...r } : null;
}

/** Runs the saved steps for `run`. True when the job is done and answered; false: the agent does it. Without a routine nothing is waited for. */
export function replay(run) {
  if (off(run)) return false;
  const key = keyOf(run.instruction), t = (run.trail = { calls: [], looked: false, spoiled: "", front: null });
  const looked = POINTS.test(key) ? frontApp().then((f) => (t.front = f?.bundle ?? null), () => null) : null;
  return load()[savedKey(run.instruction)] ? again(run, looked) : false;
}

/** An opened page is checked by the opening itself (it names the page it shows): waiting for a word on it as well cost 1.7 s on a long one. */
export const unwaited = (calls) => calls.map(([name, args]) => {
  const s = args.steps ?? [], onlyWaits = name === "act" && s.length > 0 && /^https?:/.test(String(s[0].open ?? "")) && s.slice(1).every((x) => Object.keys(x).join() === "wait");
  return onlyWaits ? [name, { ...args, steps: s.slice(0, 1), unread: true }] : [name, args];
});

async function again(run, looked) {
  const front = await looked, r = routineFor(run.instruction, front);
  if (!r) return false;
  const view = new View();
  let bad = "";
  for (const [name, args] of unwaited(r.calls)) {
    const out = name === "act" ? await fastAct(run, args, view) : await run.execute(name, args);
    const text = out.content?.map((c) => c.text ?? "").join("\n") ?? "";
    if (run.result) return true; // stopped meanwhile
    if (out.isError || /^error|not certain/.test(text)) { bad = text.split("\n").slice(0, 2).join(" ").slice(0, 200); break; }
  }
  load();
  const row = all[r.key];
  if (bad) {
    if (row && ++row.fails >= FAILS) delete all[r.key];
    store();
    run.rt?.log?.(`routine failed, over to the agent: ${bad}`);
    run.context = { ...run.context, tried: `the saved steps for this: ${bad}` };
    run.trail = { calls: [], looked: false, spoiled: "", front };
    return false;
  }
  if (row) { row.used++; row.fails = 0; row.at = Date.now(); store(); }
  run.replayed = true;
  run.rt?.log?.("routine done, no agent asked");
  run.finish(true, r.answer);
  return true;
}
