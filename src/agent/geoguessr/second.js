// The second judgement of the usual way: while the AI thinks about the first one, the same strong player looks again, now with the pictures from further
// along the road as well. Measured offline on 31 saved rounds (30 Dec 2026): six pictures 4,803 points, the first three alone 4,444, the games played 4,626.
const NEAR_KM = 80, KNOWN_KM = 15;
const of = new WeakMap(), RAD = Math.PI / 180;
export const kmApart = (a, b) => { const h = Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };

/** Asks for it, unless the first judgement could read a name: then that stands. */
export function lookAgain(x, first, ask) {
  of.delete(x);
  if (first?.named) return;
  of.set(x, { first: first?.at ?? null, judgement: Promise.resolve().then(ask).catch(() => null) });
}
export const forgetSecond = (x) => of.delete(x);

/** Where to pin now that the AI wants to pin at `pin`: { at, says } of the second judgement, or null when the AI's own place stands (it read something, or there is none). */
export async function secondFor(x, pin, within) {
  const it = of.get(x);
  if (!it) return null;
  of.delete(x);
  const own = it.first ? kmApart(it.first, pin) > NEAR_KM : Number(within) > 0 && Number(within) <= KNOWN_KM;
  if (own) return null;
  const r = await it.judgement;
  return r ? { at: r.at, says: r.says } : null;
}
