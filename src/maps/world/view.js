// Which part of the world a picture of a map shows: its coasts are laid over the land map (land.js). A view is {x, y, size}: where the left
// top corner lies in a world that is `size` points wide (Web Mercator, as Google's maps are drawn). From it every coordinate has its point.
import { isLand } from "./land.js";

const RAD = Math.PI / 180;
/** 0…1 from the date line to the date line, and from 85° north to 85° south. */
export const toWorld = (lat, lon) => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * RAD); return { u: (lon + 180) / 360, v: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) }; };
export const toPlace = (u, v) => ({ lat: (2 * Math.atan(Math.exp((0.5 - v) * 2 * Math.PI)) - Math.PI / 2) / RAD, lon: (((u % 1) + 1) % 1) * 360 - 180 });

/** The point of a place in the picture; of several (a small world repeats) the one nearest the middle. */
export function pointOf(view, lat, lon, width) {
  const { u, v } = toWorld(lat, lon), x = u * view.size - view.x, all = [-2, -1, 0, 1, 2].map((k) => x + k * view.size);
  return { x: all.reduce((a, b) => (Math.abs(b - width / 2) < Math.abs(a - width / 2) ? b : a)), y: v * view.size - view.y };
}
export const placeAt = (view, x, y) => toPlace((x + view.x) / view.size, (y + view.y) / view.size);

/** Google's blue for water, in the older and the newer style. */
export const isWater = (r, g, b) => b > 205 && b - r > 40 && g > 165 && b >= g - 2;

/** Points of the picture with what is there: 1 water, -1 land, evenly spread. `pixels`: {data, width, height, channels}, `scale` pixels to a point. */
export function samplesOf(pixels, scale = 1, across = 64) {
  const { data, width, height, channels: c } = pixels, step = Math.max(2, width / across), out = [];
  for (let y = step / 2; y < height; y += step) for (let x = step / 2; x < width; x += step) {
    const i = (Math.floor(y) * width + Math.floor(x)) * c;
    out.push(x / scale, y / scale, isWater(data[i], data[i + 1], data[i + 2]) ? 1 : -1);
  }
  return out;
}

const poles = (v) => v < 0 || v > 1;
/** How well a view fits, 0…1: land and water count alike, however much of each there is. */
export function fit(samples, x, y, size, every = 1) {
  let wet = 0, dry = 0, wetOk = 0, dryOk = 0;
  for (let i = 0; i < samples.length; i += 3 * every) {
    const v = (samples[i + 1] + y) / size;
    if (poles(v)) { if (samples[i + 2] === 1) wet++; else dry++; continue; }
    const p = toPlace((samples[i] + x) / size, v), land = isLand(p.lat, p.lon);
    if (samples[i + 2] === 1) { wet++; if (!land) wetOk++; } else { dry++; if (land) dryOk++; }
  }
  return wet && dry ? (wetOk / wet + dryOk / dry) / 2 : 0;
}

function refine(samples, start, { moves, rounds, fixed }) {
  let best = { ...start, score: fit(samples, start.x, start.y, start.size) }, step = moves;
  for (let r = 0; r < rounds; r++) {
    let better = false;
    for (const [dx, dy, ds] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [-1, -1, 0], [1, -1, 0], [-1, 1, 0]]) {
      if (ds && fixed) continue; // the size is known
      const size = best.size * (1 + ds * step.size), k = size / best.size, cx = start.w / 2, cy = start.h / 2;
      const x = (best.x + cx) * k - cx + dx * step.at, y = (best.y + cy) * k - cy + dy * step.at, score = fit(samples, x, y, size);
      if (score > best.score) { best = { ...best, x, y, size, score }; better = true; }
    }
    if (!better) step = { at: step.at / 2, size: step.size / 2 };
    if (step.at < 0.1) break;
  }
  return best;
}

/** The view of a picture, or null when its coasts don't settle it. `near`: a view it cannot be far from (after a zoom). `sizes`: how wide the world may be. */
export function findView(samples, { width: w, height: h, near, sizes, fixed, sure = 0.9 } = {}) {
  const tries = [];
  if (near && fixed) tries.push({ x: near.x, y: near.y, size: near.size, w, h });
  else if (near) for (const k of [0.8, 0.9, 1, 1.1, 1.25]) tries.push({ x: (near.x + (near.at?.x ?? w / 2)) * k - (near.at?.x ?? w / 2), y: (near.y + (near.at?.y ?? h / 2)) * k - (near.at?.y ?? h / 2), size: near.size * k, w, h });
  else {
    const found = [];
    for (const size of sizes ?? Array.from({ length: 13 }, (_, i) => 256 * 2 ** (i / 4))) {
      const step = Math.max(6, size / 80);
      for (let y = Math.min(0, size - h) - h * 0.3; y <= Math.max(0, size - h) + h * 0.3; y += step) for (let x = 0; x < size; x += step) {
        const score = fit(samples, x, y, size, 7);
        if (score > 0.62) found.push({ x, y, size, w, h, score });
      }
    }
    tries.push(...found.sort((a, b) => b.score - a.score).slice(0, 24));
  }
  let best = null;
  for (const t of tries) { const r = refine(samples, t, { moves: { at: near ? 8 : 10, size: 0.06 }, rounds: 60, fixed }); if (!best || r.score > best.score) best = r; }
  return best && best.score >= sure ? { x: best.x, y: best.y, size: best.size, score: best.score } : null;
}
