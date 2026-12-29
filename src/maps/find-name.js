// Finds a name that was read on a sign on the game's own map: the map is moved piece by piece in a spiral about the likeliest place, the names in each
// piece are read on this Mac, and it stops where the name stands. Three of five misses on 29 December 2026 had a sign that was read well (Portneuf,
// Stoney Batter Creek, Kg. Kwongsai) and a place that was then guessed.
const plain = (t) => String(t ?? "").normalize("NFKD").replace(/\p{M}/gu, "").replace(/ł/g, "l").replace(/Ł/g, "L").replace(/ß/g, "ss").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** How many letters differ, up to `most`. */
export function apart(a, b, most = 3) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const MINOR = new Set(["the", "of", "de", "la", "le", "les", "el", "du", "des", "di", "da", "do", "van", "der", "den", "am", "an", "road", "rd", "street", "st"]);
/** How well what stands on the map is this name: 1 the same, 0.9 a letter misread, 0.8 the name within a longer one, 0 not. */
export function sameName(name, read) {
  const a = plain(name), b = plain(read);
  if (a.length < 3 || b.length < 3) return 0;
  if (a === b) return 1;
  const slips = a.length >= 9 ? 2 : a.length >= 5 ? 1 : 0;
  if (slips && apart(a, b, slips) <= slips) return 0.9;
  const words = a.split(" "), there = b.split(" ");
  if (!words.some((w) => w.length > 3 && !MINOR.has(w))) return 0;
  for (let i = 0; i + words.length <= there.length; i++) {
    const part = there.slice(i, i + words.length).join(" ");
    if (part === a || (slips && apart(a, part, 1) <= 1)) return 0.8;
  }
  return 0;
}
/** The best place of any of these names among what was read: { name, read, sure, at }. */
export function bestOf(names, lines) {
  let best = null;
  for (const l of lines) for (const name of names) {
    const sure = sameName(name, l.text);
    if (sure > (best?.sure ?? 0)) best = { name, read: l.text, sure, at: [Math.round(l.x + l.width / 2), Math.round(l.y + l.height / 2)] };
  }
  return best;
}
/** The ways of a spiral about the beginning: right, down, left, left, up, up, right, right, right … */
export function* spiral() {
  const ways = ["right", "down", "left", "up"];
  for (let n = 0; ; n++) for (let i = 0; i < Math.floor(n / 2) + 1; i++) yield ways[n % 4];
}
const SURE = 0.9, AFTER = 14;
/** Moves over the map until one of the names is found. `read()` gives the names in the piece shown, `where(at)` the coordinates of a point in it, `move(way)`
 *  shows the next piece, `left()` the ms that may still be used. A name within a longer one (Saint-Léonard-de-Portneuf) is kept, and the search goes on for a
 *  while. Answers { hits: [{ name, read, sure, at, place, piece }], pieces, names }: the names read on the way tell where it is, also without a hit. */
export async function findOnMap(names, { read, move, left, where = () => null, stop = () => {}, most = 60 }) {
  const seen = new Set(), hits = [];
  let pieces = 0, took = 0;
  for (const way of spiral()) {
    stop();
    const from = Date.now(), lines = await read(), hit = bestOf(names, lines);
    pieces++;
    for (const l of lines) if (/\p{L}{3}/u.test(l.text)) seen.add(l.text);
    if (hit && !hits.some((h) => h.read === hit.read)) hits.push({ ...hit, place: where(hit.at), piece: pieces });
    if (hit?.sure >= SURE || (hits.length && pieces - hits[0].piece >= AFTER)) break;
    took = Math.max(took, Date.now() - from);
    if (pieces >= most || left() < took * 2 + 500) break;
    await move(way);
  }
  return { hits: hits.sort((a, b) => b.sure - a.sure), pieces, names: [...seen] };
}
