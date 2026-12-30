// A round of GeoGuessr (native-tools/geo.js): what it does without a screen.
import test from "node:test";
import assert from "node:assert/strict";
import { looksFor, runGeo } from "../src/agent/native-tools/geo.js";

/** A page that notes what is done with it. */
function page(ls) {
  const did = [];
  return { did, x: {
    ax: async () => (typeof ls === "function" ? ls(did) : ls).join("\n"), windowFrame: async () => ({ x: 0, y: 0, width: 1470, height: 800 }), capture: async () => ({ png: Buffer.from("p"), width: 1200 }),
    dragPoints: async () => did.push("turn"), key: async (_, k) => did.push(k), scroll: async () => did.push("scroll"), clickPoint: async () => did.push("click"),
  } };
}

test("a pin called unsure is looked at again, a sure one is not", () => {
  assert.equal(looksFor(10), 0); assert.equal(looksFor(40), 0); assert.equal(looksFor(90), 1); assert.equal(looksFor(600), 1); // a second one never moved the pin (30 Dec 2026)
  assert.equal(looksFor(undefined), 1); assert.equal(looksFor("no idea"), 1);
});

test("an unsure pin brings three more pictures and sets no pin", async () => {
  const p = page(["1 button (disabled) PLACE YOUR PIN ON THE MAP"]);
  const r = await runGeo({ pin: [10, 20], within: 100 }, { rt: { engine: p } });
  assert.match(r.text, /not guessed yet/); assert.equal(r.images.length, 3); assert.ok(!p.did.includes("space")); assert.equal(p.did.filter((d) => d === "click").length, 1, "one click far down the road");
});

test("no open round is said, and a stop ends it", async () => {
  const p = page(["1 button (disabled) PLACE YOUR PIN ON THE MAP"]), c = new AbortController(); c.abort(new Error("stopped by the user"));
  assert.match((await runGeo({ look: true }, { rt: { engine: p }, signal: c.signal })).text, /stopped by the user/);
  assert.match((await runGeo({ look: true }, {})).text, /only with the browser/);
});

test("a further look goes to new road, and far when even the country is open", async () => {
  const { stretch } = await import("../src/agent/native-tools/geo.js");
  assert.equal(stretch(80, 0), 8); assert.ok(stretch(600, 0) > 12); assert.ok(stretch(80, 1) > 12);
});

test("a game against others is seen by its address: no second look, no drive", async () => {
  const at = (url) => { const p = page(["1 button (disabled) PLACE YOUR PIN ON THE MAP"]); p.x.page = async () => ({ url }); return p; };
  const race = at("https://www.geoguessr.com/duels/abc"), alone = at("https://www.geoguessr.com/game/abc");
  assert.equal((await runGeo({ look: true }, { rt: { engine: race } })).images.length, 3); assert.ok(!race.did.includes("up") && !race.did.includes("click"));
  assert.equal((await runGeo({ look: true }, { rt: { engine: alone } })).images.length, 6);
  assert.doesNotMatch((await runGeo({ pin: [10, 20], within: 900 }, { rt: { engine: race } })).text, /not guessed yet, you were not sure/);
});

test("a long way is clicked, a short one pressed, and where a click moves nothing the arrow does it", async () => {
  const { driveAlong, differs } = await import("../src/agent/geoguessr/drive.js");
  const p = page([]); await driveAlong(p.x, "Safari", 3, { turnBy: async () => {} }); assert.deepEqual(p.did, ["up", "up", "up"]);
  const q = page([]); await driveAlong(q.x, "Safari", 17, { back: true, turnBy: async (n) => q.did.push(n) }); assert.deepEqual(q.did, [1.5, "click", "click", "up", -1.5]);
  assert.ok(differs([10, 200, 30], [90, 20, 200]) && !differs([10, 200, 30], [11, 199, 33]));
});
