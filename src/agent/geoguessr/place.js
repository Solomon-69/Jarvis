// The first judgement of a round: the three pictures of its beginning go to a stronger model at once, while Jarvis drives on and looks round again, and the
// map opens at its answer without a step of the AI between. Measured offline on 36 saved rounds (29 Dec 2026): from these three pictures alone it reached
// 4,627 points in 4 s, the whole game with all its looking 4,609 after 20 to 140 s, the everyday model alone 4,504.
export const PLACE_MODEL = "claude-opus-5-6";
export const PLACE_PROMPT = "You are a world-class GeoGuessr player. You see three street pictures of one spot, together the full circle: ahead, then each a third further right. Weigh every clue: script and language, names, road lines, bollards, poles, plates, plants, soil, sun, houses, the camera car. Compare at least two candidate regions. A name you can read decides; then give the place of that very street or village as exactly as you know it. Answer in exactly this form: one line of at most 30 words with the deciding clue and the place's name, then a last line with nothing but latitude, longitude in degrees with four decimals.";

/** { at: [lat, lon], says } from its answer, or null. The coordinates stand last. */
export function judged(answer) {
  const all = [...String(answer ?? "").matchAll(/(?<![\d.])(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)(?![\d.])/g)], m = all.at(-1);
  if (!m) return null;
  const at = [Number(m[1]), Number(m[2])];
  if (Math.abs(at[0]) > 85 || Math.abs(at[1]) > 180 || (!at[0] && !at[1])) return null;
  return { at, says: String(answer).slice(0, m.index).replace(/\s+/g, " ").trim().slice(0, 240) };
}
/** Asks for it; null when there is none within `most` ms, or no such model with this account. */
export async function judge(placer, pictures, { most = 9000, log = () => {} } = {}) {
  if (!placer || pictures.length < 3) return null;
  const from = Date.now();
  let late;
  const said = await Promise.race([placer.ask("Where is this?", "A round of GeoGuessr has just opened.", pictures.slice(0, 3)).catch(() => null), new Promise((ok) => { late = setTimeout(ok, most, null); })]);
  clearTimeout(late);
  const r = judged(said);
  log(`geo: first judgement ${r ? `${r.at.join(", ")} (${r.says.slice(0, 90)})` : "none"} after ${Date.now() - from} ms`);
  return r;
}
