// Is the game still there? A round that is over often ends on the start page, without a word such as "game over". On 27 Dec 2026 the sequence memory went
// back to its start page, and the icon that pulses there was taken for the pattern and pressed for three and a half minutes.
import { ofGame } from "./board.js";
import { gamePage, plain } from "./page.js";

const ENOUGH = 6, ALIKE = 0.25, LIKE = 0.6;
const pathOf = (url) => { try { const u = new URL(url); return `${u.origin}${u.pathname}`; } catch { return ""; } };
const buttons = (p) => [...p.start, ...p.again].filter((e) => ofGame(p, e));

export const pathNow = async (x, app) => pathOf((await Promise.resolve(x.page?.(app)).catch(() => null))?.url);
/** What a page shows now, with its address. */
export async function pageNow(x, app) {
  const [tree, path] = await Promise.all([x.ax(app), pathNow(x, app)]);
  return Object.assign(gamePage(tree), { path });
}
/** The button that begins a game, when it was not there while the game ran. */
export const newStart = (p, ran) => buttons(p).find((e) => !buttons(ran).some((o) => plain(o.text) === plain(e.text)));

/** Is it another page than the one the game ran on? A game may change its address, and most of its words stay. */
export function elsewhere(p, ran) {
  const old = [...ran.texts], kept = old.filter((t) => p.texts.has(t)).length / (old.length || 1);
  const moved = !!p.path && !!ran.path && p.path !== ran.path;
  return (old.length >= ENOUGH && kept < ALIKE) || (moved && kept < LIKE);
}
/** Why the game that ran on the page `ran` is not there any more, or null. */
export function gone(p, ran) {
  const start = newStart(p, ran);
  return start ? `the page shows “${start.text}”` : elsewhere(p, ran) ? "another page is there" : null;
}
