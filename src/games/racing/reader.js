// What a racing game writes on its picture: its clock, the checkpoint and the speed, from the lines of text the Mac reads in the window
// (NativeExecutor.screenText: [{text, x, y, width, height}]). About 0.2 s for each picture, so it follows a drive, it does not steer it.
const CLOCK = /(?:^|[^\d:])(\d{1,2})\s*:\s*(\d{2})\s*[.,:]\s*(\d{2,3})(?!\d)/, COUNT = /(?:^|[^\d/])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d/])/, SPEED = /(\d{1,3})\s*(?:k\s*m\s*\/?\s*[hnt]|mph|m\/h)/i;
const HALVES = { "⅓": "1/3", "⅔": "2/3", "½": "1/2", "¼": "1/4", "¾": "3/4" }; // "1/3" is sometimes read as one sign, "0/3" as "0/⅓"
// PolyTrack's slanted zero before the stroke is read as "ll", "D" or "U", its 3 as the Cyrillic letter (30 December 2026).
const digits = (t) => t.replace(/з/g, "3").replace(/(^|[^\p{L}\d])(?:ll|[DOUo])(?=\s*\/\s*[1-9])/gu, "$10").replace(/(\d)\s*\/\s*([⅓⅔½¼¾])/g, (_, a, b) => `${a}/${HALVES[b].slice(-1)}`).replace(/[⅓⅔½¼¾]/g, (c) => HALVES[c]).replace(/(?<=[\d:.,\s/])[oOD](?=[\d:.,\s/]|$)|^[oOD](?=[\d:/]|\s*km)/g, "0");

/** Where PolyTrack writes them, along the bottom of the window: checkpoint, clock, speed. Each by itself: in one strip the small count gets
 * lost beside the tall clock. The whole picture when the hands cannot read a part. */
export const PLACES = [[0.03, 0.9, 0.13, 1], [0.4, 0.9, 0.6, 1], [0.9, 0.92, 1, 1]];
// Not from the running view (LiveView): 119 ms instead of 319, but with it three races in Safari took 67, 106 and 78 s instead of 53, 44 and 64 (30 Dec 2026).
export const look = async (x, app) => (x.figures ? x.figures(app, PLACES) : x.screenText(app));

/** {ms, checkpoint, of, kmh}: null for what is not to be read. The running clock is the tallest one: records beside it are written smaller. */
export function readHud(lines) {
  const out = { ms: null, checkpoint: null, of: null, kmh: null };
  let tall = 0;
  const counts = new Set();
  for (const l of lines ?? []) {
    const t = digits(String(l.text ?? "")), clock = CLOCK.exec(t), count = COUNT.exec(t), speed = SPEED.exec(t), h = l.height ?? 1;
    if (clock && h >= tall) { tall = h; out.ms = (+clock[1] * 60 + +clock[2]) * 1000 + Number(clock[3].padEnd(3, "0")); }
    if (!clock && count && +count[1] <= +count[2] && +count[2] > 0) { out.checkpoint = +count[1]; out.of = +count[2]; counts.add(`${+count[1]}/${+count[2]}`); }
    if (speed && !clock) out.kmh = +speed[1];
  }
  if (counts.size > 1) out.checkpoint = out.of = null; // two readings of the same picture that differ: neither is believed
  return out;
}

const TWICE = 2, KMH = 30, LATE_MS = 700, STILL = 2;
/** Where a drive left its plan. `seen`: [{ms, checkpoint, kmh}] by the game's own clock; `expect`: the same from the practice drives, in order.
 * To {finished, ms, checkpoint, lostAt}: `lostAt` is the clock at the first of two readings in a row that do not fit, null when all fit. */
export function judge(seen, expect) {
  const at = (ms) => expect.findLast((e) => e.ms <= ms) ?? expect[0], good = seen.filter((s) => s.ms !== null);
  let off = 0, lostAt = null, from = null, still = 0, before = null;
  for (const s of good) {
    if (s.ms === before) { still++; continue; } // the clock stands: over the line, or a pause
    still = 0; before = s.ms;
    const slow = s.kmh !== null && Math.min(...expect.filter((x) => Math.abs(x.ms - s.ms) <= 250).map((x) => Math.abs(x.kmh - s.kmh)), Infinity) > KMH;
    const behind = s.checkpoint !== null && s.checkpoint < at(s.ms - LATE_MS).checkpoint;
    if (slow || behind) { from ??= s.ms; if (++off >= TWICE) lostAt ??= from; } else { off = 0; if (lostAt === null) from = null; }
  }
  const end = good.at(-1) ?? { ms: 0, checkpoint: 0 }, most = Math.max(0, ...good.map((s) => s.checkpoint ?? 0)), all = good.findLast((s) => s.of)?.of ?? Infinity;
  return { finished: still >= STILL && most >= all && end.ms > 0, ms: end.ms, checkpoint: most, lostAt };
}
