// Puts "play the number memory game until level eight" to work without a model: the words (words.js) become one call of play_game, which looks
// at the page in front and plays. Off with agent.games: false or OPENSKYDIVE_GAMES=0; then Claude plays, with the same steps.
import { playedLately } from "../../fast/games/last.js";
import { isOff } from "../switches.js";
import { playWords } from "./words.js";

export const gamesOn = (runs) => runs?.rt?.cfg?.agent?.games !== false && !isOff("OPENSKYDIVE_GAMES");

/** The plan for `said`, or null. Only for a whole sentence: "until level eight" comes last. */
export function gamePlan(said) {
  const words = playWords(said);
  if (!words || (!words.goal && !words.named && !playedLately())) return null; // "again" and nothing more: only right after a game
  return {
    rounds: [[{ name: "play_game", args: { words } }]],
    check: (texts) => ({ ok: true, text: String(texts.at(-1) ?? "").replace(/^ok:\s*/, "") || "Done." }),
  };
}
