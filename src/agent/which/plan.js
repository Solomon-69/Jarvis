// Puts "keep / close / reload {which} in {app}" to work: the words (words.js) become one call of the tool that does and checks it
// (native-tools/which-ones.js). Off with agent.which: false or OPENSKYDIVE_WHICH=0; then such a sentence goes the way it went before.
import { isOff } from "../switches.js";
import { whichWords } from "./words.js";

export const whichOn = (runs) => runs?.rt?.cfg?.agent?.which !== false && !isOff("OPENSKYDIVE_WHICH");

/** The plan for `said`, or null. `plain`: what the other patterns make of the same words; it is done instead when no tab or window fits. */
export function whichPlan(said, plain = null) {
  const w = whichWords(said);
  if (!w) return null;
  const one = w.steps.length === 1 ? w.steps[0] : null, calls = plain?.rounds?.flat() ?? [], other = calls.length === 1 ? calls[0] : null;
  if (one?.self && !one.all && one.kind === "tab" && other?.name === "in_front") return null; // "close this tab" is one key already
  if (one?.all && !one.self && !one.except && one.kind === "window" && !one.app) return null; // "close all windows": of every app (many-apps.js)
  return {
    rounds: [[{ name: "which_ones", args: { steps: w.steps, ...(w.bare && { bare: true }), ...(other && { else: { name: other.name, args: other.args } }) } }]],
    check: (texts) => ({ ok: true, text: String(texts.at(-1) ?? "").replace(/^ok:\s*/, "") || "Done." }), bare: w.bare,
  };
}

/** The words begin such a request, or are one: nobody else has to think about them while they are still being said. */
export const whichBegun = (said) => !!whichWords(said) || /^\W*(?:(?:please|hey jarvis|jarvis)\W+)*(?:don['’]?t|do not) (?:close|shut) [^,.]{2,60}\W*$/i.test(String(said ?? ""));
