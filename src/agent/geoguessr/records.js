// Never into the top 30 of a map (Solomon, 29 Dec 2026): a list of the best is for people. On a small map 24,900 is enough for it, on a large one 25,000 in
// a short time; so whoever comes to the last round with next to nothing lost gives points away there on purpose, and it is said.
const games = new WeakMap(), ROUNDS = 5, NEARLY = 4975, SOON_MS = 5 * 60_000, ASIDE_KM = 180;

/** A round has opened; `fresh`: the first of a game. */
export function roundOpened(x, fresh, now = Date.now()) { if (fresh || !games.get(x)) games.set(x, { from: now, points: [] }); }
export function roundScored(x, points, last) { if (last) games.delete(x); else games.get(x)?.points.push(points); }

/** Whether this last round would end in a score for the list: four rounds of 4,975 on average or more, in under five minutes. */
export function wouldBeRecord(x, now = Date.now()) {
  const g = games.get(x);
  return !!g && g.points.length === ROUNDS - 1 && g.points.reduce((n, p) => n + p, 0) >= NEARLY * (ROUNDS - 1) && now - g.from < SOON_MS;
}
/** A place well beside the true one, about 180 km towards the equator (some 450 points less); `onLand` puts it on land. */
export function beside([lat, lon], onLand = (a, b) => ({ lat: a, lon: b })) { const p = onLand(lat + (lat > 0 ? -1 : 1) * (ASIDE_KM / 111), lon); return p.sea ? [lat, lon] : [p.lat, p.lon]; }
export const SPARED = "I gave points away in this last round on purpose: a game this good would stand among the best of the map, and that list is for people";
