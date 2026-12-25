// A wait for a number that is on its way: the screen shows the words waited for with another number in them ("14 %" for "100 %"), and that number moves.
// Such a wait is worth going on with; any other ends after its usual time.
import { withoutNumbers } from "./on-screen.js";

const COUNTS_MS = 120_000, MOVES_MS = 5_000;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** For one wait: call it with every dump of the window; true while the number waited for is still moving. */
export function countingTowards(words) {
  if (typeof words !== "string" || !/\d/.test(words)) return () => false;
  const alike = new RegExp(words.trim().replace(/^#+ +/, "").split(/(\d+(?:[.,:]\d+)*)/).map((part, i) => (i % 2 ? "\\d+(?:[.,:]\\d+)*" : esc(part))).join(""), "g");
  const began = Date.now();
  let shown = null, moved = 0;
  return (dump) => {
    const now = withoutNumbers(dump).match(alike)?.join("|") ?? null;
    if (now !== null && shown !== null && now !== shown) moved = Date.now();
    shown = now;
    return now !== null && Date.now() - moved < MOVES_MS && Date.now() - began < COUNTS_MS;
  };
}
