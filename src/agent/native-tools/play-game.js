// Plays the game on the page in front, when it is one that is played by a rule: a number to remember, or a row of lights to repeat. Which game it
// is, the title of the page says; until when, the sentence. Anything else is an error, and Claude goes on with what was seen.
import { frontApp } from "../../executor/pen.js";
import { lastGame } from "../../fast/games/last.js";
import { rulesOf, withRules } from "../../rules/index.js";
import { asked, SAID_PLAY } from "../../rules/words.js";
import { playFor } from "../games/words.js";
import { isBrowser } from "../weblink.js";

const TRIES = 3;
const askedOn = new Map(); // title → the words that asked for the game there, for "again" in the same session; written down nowhere
const until = (g) => (g ? `${g.of} ${g.n}` : undefined);
const sentence = (s) => { const t = String(s).trim(); return t ? `${t[0].toUpperCase()}${t.slice(1).replace(/\.?$/, ".")}` : ""; };

export async function runPlayGame({ words } = {}, { rt, agent, signal, front = frontApp } = {}) {
  const engine = rt?.engine, x = engine?.x;
  if (!words || typeof x?.page !== "function" || typeof engine.plan !== "function") return { text: "error: no page can be read here" };
  const at = await front().catch(() => null), app = at?.bundle;
  if (!app || !isBrowser(at.name)) return { text: "error: no game page is in front: open it first, then {play: …} plays it by itself" };
  const title = (await x.page(app).catch(() => null))?.title ?? "", game = playFor(words, title, lastGame(title));
  if (!game) return { app, text: `error: the page in front (“${title.slice(0, 60)}”) is not known as that game` };
  const said = agent?.said ?? [], before = game.again ? askedOn.get(title) : null;
  if (asked(said, SAID_PLAY)) askedOn.set(title, said.join(" "));
  // "Again" means what was asked for before: the fixed rules read those words too, or the answer button of the game would be a button that sends.
  const rules = before && !asked(said, SAID_PLAY) ? rulesOf([...said, before]) : null;
  let failed = "";
  for (let n = 1; n <= TRIES; n++) {
    const step = { play: game.game, ...(game.goal && { until: until(game.goal) }), ...(game.again && n === 1 && { again: true }) };
    const go = () => engine.plan({ app, steps: [step] }, { signal, onStep: (s) => agent?.onStep?.(s) }), r = await (rules ? withRules(rules, go) : go());
    if (r?.ok !== false) return { app, text: `ok: ${sentence(r?.events?.at(-1)?.note ?? "")}${n > 1 ? ` It took ${n} tries.` : ""}` };
    failed = r.failed?.error ?? "it stopped";
    if (signal?.aborted || !/^lost\b/.test(failed)) break; // only a lost game is worth the same again
  }
  return { app, text: `error: ${failed}` };
}
