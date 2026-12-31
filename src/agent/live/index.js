// Puts live.js to work in the service: who acts, who thinks, and what becomes of the whole sentence when it comes.
import { worksInFront } from "../stage.js"; import { clearStageOf } from "../clear-stage.js"; import { sightOf, unseenAsked } from "../out-of-sight.js";
import { isOff } from "../switches.js";
import { plainRequest } from "../intent.js";
import { agentSettings } from "../settings.js";
import { keepPlan } from "../kept-rules.js";
import { instantPlan, startInstant } from "../instant.js";
import { whichBegun, whichOn } from "../which/plan.js"; import { gamePlan, gamesOn } from "../games/plan.js"; import { deskOn, deskPlan } from "../desk/plan.js";
import { actor } from "./acts.js";
import { understandOf } from "../understand.js";
import { Ahead } from "./ahead.js";
import { Live } from "./live.js";
import { placesIn } from "./places.js";
import { readSays } from "./says.js";
import { planPart } from "./plan.js";
import { wantsDrawing } from "../../drawing/words.js";

const POINTS = /\b(?:this|these|those|here|selected|selection|highlighted|ceci|ça|esto|dies\w*)\b/i; // what they point at comes with the whole sentence
const EDIT_MS = 5 * 60_000;

/** On a Mac, unless a test scripts the planner or it is switched off (agent.live: false, OPENSKYDIVE_LIVE=0). */
export const liveOn = (runs, os = process.platform) => os === "darwin" && !runs.brains.planner && runs.rt.cfg?.agent?.live !== false && runs.rt.cfg?.agent?.instant !== false && !isOff("OPENSKYDIVE_LIVE") && !isOff("OPENSKYDIVE_INSTANT");

/** One part of working while they speak, by its switch (the environment) or its setting. */
export const speaks = (runs, what) => !isOff(`OPENSKYDIVE_SPEAK_${what.toUpperCase()}`) && runs.rt?.cfg?.agent?.[`speak${what[0].toUpperCase()}${what.slice(1)}`] !== false;

/** What opens while they speak, by rule: searches, and sites and apps by their name; each can be switched off alone. */
export function aheadOf(runs, { act, log }) {
  const search = speaks(runs, "search"), places = speaks(runs, "places");
  return search || places ? new Ahead({ act, log, ...(!search && { read: () => ({ app: null, items: [], turns: [] }) }), ...(places && { places: (text) => placesIn(text, planPart) }), ...(speaks(runs, "says") && { says: (o) => readSays(o) }) }) : null;
}

/** "Keep weather and music, close everything else" is read by its own rules (which/): the Mac's language model might make "close all apps" of it. */
const notWhich = (runs, u) => u && { peek: (words) => (whichOn(runs) && whichBegun(words) ? null : u.peek(words)), read: (words) => u.read(words) };

export function makeLive(runs) {
  const act = actor(runs), log = (s) => runs.rt?.log?.(s), ahead = aheadOf(runs, { act, log });
  return new Live({ log, act, ahead, begins: (words) => { if (unseenAsked(words)) sightOf(runs.rt).begin(words); if (worksInFront(runs.rt)) void clearStageOf(runs.rt).begin(words); }, understand: runs.rt ? notWhich(runs, understandOf(runs.rt)) : null, agent: (words, { live, speaking, after, first }) => {
    if (!first && runs.room?.some) return null; // others are talking: nobody thinks about it before the sentence is known to be for Jarvis
    const busy = runs.active && !runs.active.result;
    if (instantPlan(words) || keepPlan(words) || (whichOn(runs) && whichBegun(words)) || (gamesOn(runs) && gamePlan(words)) || (deskOn(runs) && deskPlan(words))) return null; // answered by Jarvis itself once it is whole
    if (sightOf(runs.rt).asks(words)) return null; // "show me what you did": its windows are brought up at the end of the sentence
    if (busy || POINTS.test(words) || (!first && !plainRequest(words)) || (runs.resident.edit && Date.now() - runs.resident.edit.at < EDIT_MS)) return null;
    try {
      const settings = agentSettings(runs.rt), context = { live, speaking, ...(sightOf(runs.rt).begin(words) && { unseen: true }) };
      if (runs.channel.delegates(settings)) { const run = runs.delegate(words, { context, settings, after, speak: runs.voiceWanted }); sightOf(runs.rt).takes(run); return run; }
      return runs.start(words, { context, after, speak: runs.voiceWanted, begun: true });
    } catch (e) { runs.rt.log?.(`voice live: no agent yet: ${e.message}`); return null; }
  } });
}

/** The app offers a sentence to the task before it first, and to a new one when that task is gone: two calls within milliseconds. What was done while
 * they spoke is told to both, otherwise the second one does it all again ("… reload it, then close …" reloaded twice; e6 and e9, 27 Dec 2026). */
const TWICE_MS = 2500, told = new WeakMap();
function settledNow(runs, instruction) {
  const key = String(instruction), l = runs.live?.settle(instruction), before = told.get(runs);
  if (l) told.set(runs, { key, l, at: Date.now() });
  return l ?? (before?.key === key && Date.now() - before.at < TWICE_MS ? before.l : null);
}

/** The whole sentence, of which some was done already: { run } that goes on with it, { instruction, context, after } for what is left, or null. */
export function goOn(runs, instruction, options = {}) {
  const l = settledNow(runs, instruction);
  if (!l) return null;
  if (l.agentRun) { if (options.speak) l.agentRun.speak = true; return { run: l.agentRun }; }
  runs.rt.log?.(`voice live: ${l.did.length} parts were done while they spoke${l.rest ? `; left: ${l.rest.slice(0, 60)}` : ""}`);
  if (wantsDrawing(instruction)) return { instruction, context: options.context, after: Promise.all([options.after, l.idle]) }; // "Open Safari and draw a tiger": one wish, never only its first half
  // "We arrive at Waverley. Open Maps and show me how to get from there …": Maps was open, and the rest did not know where "there" is (28 Dec 2026).
  const whole = l.rest && String(l.rest).trim() !== String(instruction).trim() ? `All that the user said, for what the rest refers to (do only the rest): “${instruction}”` : "";
  const context = { ...options.context, live: whole ? () => [l.note?.(), whole].filter(Boolean).join("\n") : l.note };
  if (l.rest) return { instruction: l.rest, context, after: Promise.all([options.after, l.idle]) };
  const run = startInstant(runs, instruction, { ...options, context, settings: agentSettings(runs.rt), after: Promise.all([options.after, l.idle]), plan: { rounds: [], check: l.verdict } });
  return run ? { run } : { instruction, context, after: l.idle };
}
