// The profile for 5,000 points (Solomon, 29 Dec 2026): at the words "5,000", "5k", "full points" the exact spot is looked for, not the region: the
// place is decided from the street, found on the game's own map and pinned there, in under a minute. It switches on by the words, not by the AI, also in the middle of a game, and stays on for that game.
const on = new WeakMap();
const FULL = /\b(?:5[,. ]?000|5 ?k|25[,. ]?000|25 ?k|(?:twenty[- ]?)?five thousand)\b|\b(?:full|maximum|max|perfect|all the) (?:points|score|marks|game|rounds?)\b|\bperfect (?:guess|pin)/i;
const ASKS = /^\W*(?:why|how|what|did|do you|does|is|was|were|when|who)\b/i;
/** Words that want the full points: a wish, not a question about them. */
export const wantsExact = (words) => FULL.test(String(words ?? "")) && !ASKS.test(String(words ?? ""));

export const setExact = (x, yes) => { if (x) on.set(x, !!yes); };
export const isExact = (x) => on.get(x) === true;
/** The close work on the map for 5,000 (30 Dec 2026, night): 43 rounds, mean 4,570 to 4,870 at 34 to 52 s and none full; the usual way beside it 35 rounds,
 * mean 4,662 at 22 s and one full. Slower and not proven better, so "5,000" plays the usual way until the close work wins on saved rounds too. */
export const closeWork = { on: false };
export const worksClose = (x) => closeWork.on && isExact(x);
export const USUAL = "GOING FOR 5,000 (the user asked for it; say at most \"Going for 5,000\", promise nothing and excuse nothing).";

/** What the AI is told with the first pictures of each round. */
export const GUIDE = "GOING FOR 5,000 (the user asked for it; say at most \"Going for 5,000\", promise nothing and excuse nothing), and fast: a round takes 25 to 45 seconds, four to six steps. "
  + "1. From the first pictures decide the place at once, as exactly as you can: name, road, bend. Nothing there that names the place or its road? Then drive on once, {geo: {go: \"ahead\", times: 16}}, as fast players do in nearly every round, and decide. "
  + "2. Only a region, no name? Then pin it at once by numbers with how far off it may be, {geo: {pin: [lat, lon], within: km}}: the map cannot make that exact. A name or the very place known? Go straight there on the game's own map: {geo: {map: [lat, lon], zoom: 13}}, zoom 11 when only the region is known. 3. Zoom in on the spot, {geo: {map: {at: [x, y]}, by: 3}}, until single streets and names show, and find where you stand: the street's or village's name, a junction, a bend, water, which way the road runs (compass at the top of the street pictures). A name you know but don't see there: look a little beside it, coordinates are up to 7 km off. "
  + "4. Pin it on that picture, which guesses: {geo: {pin: {at: [x, y]}, because: \"...\"}}. The pin belongs where the round began. When a sign, a road name or a town gives the place, pin there at once. "
  + "Read something closer, {geo: {read: [picture, x, y]}}, only when it can be read and decides the place; drive on, {geo: {go: \"ahead\", times: 8}}, only when nothing at all names the region. Give best: [lat, lon] with every step: it is taken when the time is up.";
/** The same beside each further step. */
export const LEFT = (s) => ` ${Math.max(0, Math.round(s))} s left in this round.`;
