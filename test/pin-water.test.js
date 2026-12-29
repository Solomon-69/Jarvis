// No guess in the sea: a place in the water goes to the nearest land, islands stay themselves, and a pin that stands in the water of the picture is noticed.
import test from "node:test";
import assert from "node:assert/strict";
import { onLandNear, standsWrong } from "../src/maps/pin.js";
import { isLand, onLand } from "../src/maps/world/land.js";

test("200 places in the water near a coast end on the nearest land", () => {
  let n = 0, seed = 7; const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  while (n < 200) {
    const lat = next() * 120 - 55, lon = next() * 360 - 180, land = isLand(lat, lon) ? null : onLand(lat, lon, 60);
    if (!land) continue;
    n++;
    const to = onLandNear(lat, lon);
    assert.ok(!to.sea && isLand(to.lat, to.lon) && to.moved <= land.moved + 1, `${lat}, ${lon}`);
  }
});

test("islands are not swallowed", () => {
  for (const [lat, lon] of [[39.57, 2.65], [38.7, 1.45], [35.51, 12.6], [36.42, 25.43], [-0.52, 166.93], [-27.11, -109.35], [49.43, -2.36], [4.175, 73.51], [-15.12, -147.65], [48.04, -4.85]]) assert.ok(onLandNear(lat, lon).moved <= 5, `${lat}, ${lon}`);
});

test("a pin that stands in the water of the picture is noticed, one at a coast or a lake is not", () => {
  const ring = (n, wet, land) => Array.from({ length: n }, () => [wet, land]);
  assert.equal(standsWrong(ring(80, true, true)), true);
  assert.equal(standsWrong([...ring(40, true, false), ...ring(40, false, true)]), false);
  assert.equal(standsWrong([...ring(70, true, false), ...ring(10, true, true)]), false, "a small island: mostly water is right");
  assert.equal(standsWrong([...ring(50, true, true), ...ring(30, false, true)]), false, "a lake");
  assert.equal(standsWrong([]), false);
});

test("a pin counts as set only when it is seen at the point", async () => {
  const { appeared } = await import("../src/maps/pin.js"), map = Array.from({ length: 300 }, () => 200), pin = map.map((v, i) => (i < 150 ? 60 : v));
  assert.equal(appeared(map, map), false); assert.equal(appeared(map, pin), true); assert.equal(appeared(map, map.map((v) => v - 6)), false);
});

test("a map without any coast is no map to go by", async () => {
  const { blank } = await import("../src/maps/pin.js");
  const picture = (wet) => Array.from({ length: 200 }, (_, i) => [i % 20, Math.floor(i / 20), i < wet ? 1 : -1]).flat();
  assert.equal(blank(picture(200)), true);
  assert.equal(blank(picture(0)), true);
  assert.equal(blank(picture(120)), false);
});
