// Onshape by voice: words to sizes, sizes to a plan, a plan to one feature, and the check of what was built (src/onshape/).
import test from "node:test";
import assert from "node:assert/strict";
import { modelChanged, modelWanted } from "../src/onshape/words.js";
import { planShape, SHAPES, sizeOf } from "../src/onshape/shapes.js";
import { featureScript } from "../src/onshape/script.js";
import { Onshape } from "../src/onshape/client.js";
import { connectOnshape, forgetModel, NO_KEYS, onshapeCall, runOnshape } from "../src/onshape/tool.js";

test("a shape and its sizes, as people say them", () => {
  assert.deepEqual(modelWanted("Make a box with a lid in Onshape, 10 by 6 by 4 centimetres"), { shape: "box", sizes: { length: 100, width: 60, height: 40 } });
  assert.deepEqual(modelWanted("build a gear with 24 teeth in Onshape, 10 mm thick, with a bore of 8 mm").sizes, { teeth: 24, thickness: 10, bore: 8 });
  assert.deepEqual(modelWanted("create a mug in Onshape 9 cm tall").sizes, { height: 90 });
  assert.equal(modelWanted("make a robot in Onshape"), null); assert.equal(modelWanted("make a box"), null); assert.equal(modelWanted("open Onshape"), null);
});

test("a change keeps every other size", () => {
  const box = planShape("box", { length: 100, width: 60, height: 40 }), to = (s) => modelChanged(s, box);
  assert.equal(to("make it 2 centimetres taller").height, 60); assert.equal(to("make it 12 cm long").length, 120); assert.equal(to("make it twice as wide").width, 120);
  assert.equal(to("make the walls 3 mm").wall, 3); assert.equal(to("make it 10 percent smaller").length, 90); assert.equal(to("make it 50 cm lower"), null); assert.equal(to("open Notes"), null);
});

test("every shape has a plan of the size it should have, and impossible ones are refused", () => {
  for (const s of Object.keys(SHAPES)) for (const b of sizeOf(planShape(s))) assert.ok(b.size.every((v) => v > 0), s);
  assert.deepEqual(sizeOf(planShape("shelf bracket", { depth: 150, height: 100 }))[0].size, [150, 30, 100]); assert.deepEqual(sizeOf(planShape("phone stand"))[0].size, [80, 85, 100]);
  assert.throws(() => planShape("box", { wall: 40 })); assert.throws(() => planShape("gear", { teeth: 3 })); assert.throws(() => planShape("cube", { side: NaN }));
});

const HEAD = "FeatureScript 2796;\nimport(path : \"onshape/std/geometry.fs\", version : \"2796.0\");";
test("one feature holds the whole model", () => {
  const s = featureScript(planShape("box"), HEAD);
  assert.ok(s.startsWith(HEAD)); assert.match(s, /export const jarvisModel = defineFeature/); assert.match(s, /fCuboid\(context, id \+ "add0x0", \{ "corner1" : vector\(0, 0, 0\) \* millimeter, "corner2" : vector\(100, 60, 40\) \* millimeter \}\);/);
  assert.equal((s.match(/BooleanOperationType.SUBTRACTION/g) ?? []).length, 2); assert.equal([...s].filter((c) => c === "{").length, [...s].filter((c) => c === "}").length);
});

/** A stand-in for Onshape: `size` in millimetres is what it says it built. */
function site({ size = [100, 130, 40], parts = 2, status = "OK" } = {}) {
  const asked = [], reply = (v, code = 200) => ({ ok: code < 300, status: code, json: async () => v, text: async () => "" });
  return { asked, fetch: async (url, { method, body, headers }) => {
    const p = url.replace("https://cad.onshape.com/api/v10", ""); asked.push(`${method} ${p}`);
    if (headers.authorization !== `Basic ${Buffer.from("a:b").toString("base64")}`) return reply({}, 401);
    if (p === "/documents") { assert.equal(JSON.parse(body).isPublic, true); return reply({ id: "D", defaultWorkspace: { id: "W" } }); }
    if (/elements$/.test(p)) return reply([{ id: "P", elementType: "PARTSTUDIO" }]); if (p === "/featurestudios/d/D/w/W") return reply({ id: "F" });
    if (/featurespecs$/.test(p)) return reply({ featureSpecs: [{}], sourceMicroversion: "M" }); if (/featurestudios.*F$/.test(p)) return reply({ contents: HEAD });
    if (/\/features/.test(p)) { assert.equal(JSON.parse(body).feature.namespace, "eF::mM"); return reply({ feature: { featureId: "X/1" }, featureState: { featureStatus: status } }); }
    if (/boundingboxes$/.test(p)) return reply({ lowX: 0, lowY: 0, lowZ: 0, highX: size[0] / 1000, highY: size[1] / 1000, highZ: size[2] / 1000 });
    return reply(Array.from({ length: parts }, () => ({}))); } };
}

test("built, measured, then changed in the same place; a wrong size is never called done", async () => {
  forgetModel(); const s = site(), opened = [], o = { keys: () => "a:b", make: (keys) => new Onshape({ keys, fetch: s.fetch }), open: async (_a, x) => opened.push(x.url) };
  const first = await runOnshape(onshapeCall("make a box with a lid in Onshape").args, o);
  assert.match(first.text, /^ok: Box built in Onshape in .*10 by 6 by 4 centimetres, measured\. Everybody can see/); assert.deepEqual(opened, ["https://cad.onshape.com/documents/D/w/W/e/P"]);
  const n = s.asked.length, wrong = await runOnshape(onshapeCall("make it 2 centimetres taller").args, o);
  assert.match(wrong.text, /^error: the model is there, but it measures 100\.0 by 130\.0 by 40\.0 instead of 100\.0 by 130\.0 by 60\.0/); assert.ok(s.asked.slice(n).some((a) => a.endsWith("/features/featureid/X%2F1"))); assert.equal(s.asked.length - n, 5); assert.equal(opened.length, 1);
  forgetModel(); assert.equal((await runOnshape({ shape: "mug" }, { keys: () => null })).text, NO_KEYS); assert.equal(onshapeCall("make it 2 centimetres taller"), null);
  assert.match((await runOnshape({ shape: "box" }, { ...o, keys: () => "x:y" })).text, /does not know these keys/); forgetModel();
});

test("keys are kept only after Onshape has taken them", async () => {
  let kept = null; const o = { make: (keys) => new Onshape({ keys, fetch: site().fetch }), read: () => ({ other: "k" }), write: (v) => { kept = v; } };
  await assert.rejects(connectOnshape({ access: "x", secret: "y" }, o)); assert.equal(kept, null); await connectOnshape({ access: "a", secret: "b" }, o); assert.deepEqual(kept, { other: "k", onshape: "a:b" });
  await connectOnshape({}, { ...o, read: () => kept }); assert.deepEqual(kept, { other: "k" });
});
