// Land or water, for every twentieth of a degree (about 5 km): land.bin, one bit each, made from Natural Earth's 1:10m land, islands and lakes
// (public domain, naturalearthdata.com). A guess in a game about places never lies in the sea.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

export const PER_DEGREE = 20;
const W = 360 * PER_DEGREE, H = 180 * PER_DEGREE;
let bits;
const map = () => (bits ??= inflateSync(readFileSync(new URL("./land.bin", import.meta.url))));

export function isLand(lat, lon) {
  if (!(lat > -90 && lat < 90)) return false;
  const x = Math.floor((((lon + 180) % 360) + 360) % 360 * PER_DEGREE), y = Math.min(H - 1, Math.floor((90 - lat) * PER_DEGREE)), n = y * W + x;
  return (map()[n >> 3] >> (7 - (n & 7)) & 1) === 1;
}

/** The point itself when it is on land, else the nearest land within `most` kilometres, else null. */
export function onLand(lat, lon, most = 300) {
  if (isLand(lat, lon)) return { lat, lon, moved: 0 };
  const step = 1 / PER_DEGREE, perLon = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  let best = null;
  for (let r = 1; r * step * 111.2 * perLon <= most && (!best || r * step * 111.2 * perLon < best.moved); r++) {
    for (let k = -r; k <= r; k++) for (const [dy, dx] of [[r, k], [-r, k], [k, r], [k, -r]]) {
      const a = lat + dy * step, o = lon + dx * step;
      if (!isLand(a, o)) continue;
      const moved = 111.2 * Math.hypot(dy * step, dx * step * perLon);
      if (moved <= most && (!best || moved < best.moved)) best = { lat: a, lon: ((o + 540) % 360) - 180, moved };
    }
  }
  return best;
}
