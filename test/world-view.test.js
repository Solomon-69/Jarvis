import test from "node:test";
import assert from "node:assert/strict";
import { isLand, onLand } from "../src/maps/world/land.js";
import { findView, placeAt, pointOf, samplesOf } from "../src/maps/world/view.js";

const km = (a, b) => 111.2 * Math.hypot(a.lat - b.lat, (((a.lon - b.lon + 540) % 360) - 180) * Math.cos((a.lat * Math.PI) / 180));
/** A drawn map: blue water, grey land, and names lying over it. */
function picture(view, width, height, scale = 2) {
  const W = width * scale, H = height * scale, data = new Uint8Array(W * H * 3);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = placeAt(view, x / scale, y / scale), wet = !isLand(p.lat, p.lon), c = rnd() < 0.04 ? [90, 90, 90] : wet ? [144, 218, 238] : [240, 240, 235];
    data.set(c, (y * W + x) * 3);
  }
  return { data, width: W, height: H, channels: 3 };
}

test("land and water", () => {
  for (const [lat, lon] of [[48.85, 2.35], [35.9, 14.45], [32.3, -64.78], [-33.9, 151.1]]) assert.ok(isLand(lat, lon), `${lat},${lon}`);
  for (const [lat, lon] of [[40, -40], [41, 51], [46.45, 6.55], [0, 179.9]]) assert.ok(!isLand(lat, lon), `${lat},${lon}`);
});
test("a point in the water moves to the nearest land, far out there is none", () => {
  const p = onLand(43.2, 5.3); assert.ok(isLand(p.lat, p.lon) && p.moved < 25);
  assert.equal(onLand(-45, -120), null);
  assert.deepEqual(onLand(48.85, 2.35), { lat: 48.85, lon: 2.35, moved: 0 });
});
test("a world map is recognised, and a place lies within 30 km of its point", () => {
  for (const view of [{ x: 40, y: 90, size: 610 }, { x: -20, y: 130, size: 820 }, { x: 300, y: 200, size: 1024 }]) {
    const w = 640, h = 420, t = process.cpuUsage(), got = findView(samplesOf(picture(view, w, h), 2), { width: w, height: h }), spent = process.cpuUsage(t).user / 1000; // its own work, not the time a busy Mac makes it wait
    assert.ok(got, `not found ${JSON.stringify(view)}`);
    for (const [lat, lon] of [[52, 21], [-23, -47], [35, 137]]) {
      const p = pointOf(view, lat, lon, w); if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
      const off = km({ lat, lon }, placeAt(got, p.x, p.y)); assert.ok(off < 30, `${off.toFixed(1)} km off at ${view.size}`);
    }
    assert.ok(spent < 4000, `${spent} ms`);
  }
});
test("after a zoom the view is found again from about where it must be", () => {
  const w = 640, h = 420, view = { x: 2800, y: 1650, size: 5200 }, near = { x: view.x * 1.04 + 9, y: view.y * 1.04 - 8, size: view.size * 1.04 };
  const got = findView(samplesOf(picture(view, w, h), 2), { width: w, height: h, near });
  assert.ok(got); assert.ok(km(placeAt(view, 320, 210), placeAt(got, 320, 210)) < 8);
});
