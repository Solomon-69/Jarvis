// QuickTime find_color (merged steps, merge.js): find the first frame of the open movie whose picture is
// mostly one named colour, locally, then seek there and pause. One call instead of a contact sheet, a
// narrower contact sheet and a seek (three model turns). Apple's own decoder reads small frames (native/ Film.swift): a coarse
// pass at 10 a second, then a fine one at 60 a second just before the first hit.

export const COLORS = ["red", "green", "blue", "yellow", "white", "black"];

// Whether a frame's mean colour is the named one.
export function isColor(name, [r, g, b]) {
  switch (name) {
    case "red": return r >= 140 && g <= 0.55 * r && b <= 0.55 * r;
    case "green": return g >= 120 && r <= 0.6 * g && b <= 0.6 * g;
    case "blue": return b >= 120 && r <= 0.6 * b && g <= 0.7 * b;
    case "yellow": return r >= 150 && g >= 150 && b <= 0.5 * Math.min(r, g);
    case "white": return r >= 200 && g >= 200 && b >= 200;
    case "black": return r <= 40 && g <= 40 && b <= 40;
    default: return false;
  }
}

// The time of the first frame of `color` in [start, end), or null. colors(times) -> [[r, g, b]] for these seconds.
export async function firstColorTime(color, { start, end, colors }) {
  const step = Math.max(0.1, (end - start) / 600), from = Array.from({ length: Math.ceil((end - start) / step) }, (_, i) => +(start + i * step).toFixed(3));
  const i = (await colors(from)).findIndex((m) => m?.length && isColor(color, m));
  if (i < 0) return null;
  if (i === 0) return from[0];
  const n = Math.ceil(step * 60), fine = Array.from({ length: n + 1 }, (_, k) => +(from[i - 1] + (k * step) / n).toFixed(3));
  const j = (await colors(fine)).findIndex((m) => m?.length && isColor(color, m));
  return j < 0 ? from[i] : fine[j];
}
