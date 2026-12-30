// Games that have no app of their own on a Mac and are played through GeForce NOW. "Open Fortnite" lost 12 s on 30 December 2026: no app of that name,
// a search over the disk, GeForce NOW opened through Finder, and then waits for words that a game's picture never tells the accessibility tree.
import { existsSync } from "node:fs";

const GAMES = /^(?:fortnite|rocket league|apex(?: legends)?|genshin(?: impact)?|cyberpunk(?: 2077)?|call of duty(?:.*)?|the witcher 3|destiny 2|fall guys|counter[- ]?strike(?: 2)?|cs ?2|overwatch(?: 2)?|marvel rivals)$/i;
const PLACES = ["/Applications/GeForceNOW.app", `${process.env.HOME ?? ""}/Applications/GeForceNOW.app`];
export const CLOUD_APP = "GeForceNOW";

/** The app that plays this game on this Mac, or null: only after opening the game itself has failed. */
export const cloudAppFor = (name, exists = existsSync) => (GAMES.test(String(name ?? "").trim()) && PLACES.some((p) => exists(p)) ? CLOUD_APP : null);

export const cloudNote = (game) => `ok: ${game} has no app of its own on this Mac: it is played through ${CLOUD_APP}, which is the front app now. Observe ${CLOUD_APP}, choose ${game} there and its Play button. ` +
  `Its start takes about half a minute. The game itself is only a picture: no wait for a word in it (ax_contains "Lobby", "Loading") can come true, so use wait ms and look at a small screenshot.`;
