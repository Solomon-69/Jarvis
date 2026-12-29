// The profile for 5,000 points (Solomon, 29 Dec 2026): at the words "5,000", "5k", "full points" the exact spot is looked for, not the region, with the
// whole time of the round. It switches on by the words, not by the AI, also in the middle of a game, and stays on for that game.
const on = new WeakMap();
const FULL = /\b(?:5[,. ]?000|5 ?k|25[,. ]?000|25 ?k|(?:twenty[- ]?)?five thousand)\b|\b(?:full|maximum|max|perfect|all the) (?:points|score|marks|game|rounds?)\b|\bperfect (?:guess|pin)/i;
const ASKS = /^\W*(?:why|how|what|did|do you|does|is|was|were|when|who)\b/i;
/** Words that want the full points: a wish, not a question about them. */
export const wantsExact = (words) => FULL.test(String(words ?? "")) && !ASKS.test(String(words ?? ""));

export const setExact = (x, yes) => { if (x) on.set(x, !!yes); };
export const isExact = (x) => on.get(x) === true;

/** What the AI is told with the first pictures of each round. */
export const GUIDE = "GOING FOR 5,000 (the user asked for it; say at most \"Going for 5,000\", promise nothing and excuse nothing): 5,000 needs the pin within about 150 metres of where this round began, so find the exact spot, not the region. "
  + "1. Country and region from the pictures; give best and because with every step. 2. Find what exists only once: a town sign with a distance, a road number with its kilometre, a street name, a shop or school with its place, a phone number: {geo: {read: [picture, x, y]}}, and drive to signs and junctions with {geo: {go: \"ahead\", times: 12}}, remembering how far you went. "
  + "3. {geo: {map: [lat, lon], zoom: 13}} shows the game's own map there, to read names and roads; {geo: {map: {at: [x, y]}, by: 3}} goes 3 steps closer about that point of the last map picture (by: -3 further out). A name read on a sign is looked for by itself, 100 km around in 40 s: {geo: {find: \"Portneuf\", map: [lat, lon]}} (the likeliest place; zoom 14 for hamlets, streams and streets, 10 for a whole region; several spellings: find: [\"Kg. Kwongsai\", \"Kwongsai\"]). Always do that with a village, stream, street or district you read, before you guess where it is; a shop named after a town counts too. Match the shape: which way the road runs by the compass at the top, bends, junctions, water, railway, houses. If two places fit, look for the one clue that tells them apart. "
  + "4. {geo: \"start\"} brings you back to where the round began, in pictures: the pin belongs there, not where you drove to. 5. {geo: {pin: {at: [x, y]}, matched: [\"...\", \"...\"], because: \"...\"}} (matched: two particular things you saw in the street pictures and see on this very spot of the map, such as a name, a junction's shape, a bridge; scenery that fits is no match) on a map picture of zoom 15 or more pins that very point and guesses. Coordinates alone land kilometres off, so {pin: [lat, lon]} only shows you the map there. Use the time: do not pin while the spot is not matched, but always keep a best guess.";
/** To a pin that comes early, on a spot that is not matched. */
export const NOT_YET = "A guess by region is not what was asked, and there is time. Go on looking: {geo: {go: \"ahead\", times: 20}} until something can be read; drive to a sign or a junction not read yet, the other way too; look for a sign's name on the map ({geo: {find: \"...\", map: [lat, lon]}}, then about another town); compare the shape of the road. When the time is nearly up your pin is taken as it is.";
/** The same beside each further step. */
export const LEFT = (s) => ` ${Math.max(0, Math.round(s))} s left in this round.`;
