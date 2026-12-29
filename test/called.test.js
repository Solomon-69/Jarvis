import { test } from "node:test";
import assert from "node:assert/strict";
import { isCalled, samplesOf } from "../src/voice/called.js";

test("the name is known at the start of a line, also as it is written when it is said very fast", () => {
  for (const t of ["Hey Jarvis, we just", "Jarvis, open Safari.", "Hey Chargus, I'm looking after my", "Hey Jargus, we're moving.", "Hey drivers, I'm giving a short talk", "Page office, I scanned.", "Hey charges, how much is 40?", "Hey Chavez, what is 100?", "Page artists, what is 100?", "Pagearvis, what is a hundred?"]) assert.equal(isCalled(t), true, t);
});

test("ordinary talk calls nobody", () => {
  for (const t of ["The drivers were late.", "Drivers, please wait here.", "In which year did the Berlin Wall fall?", "I told Jarvis about it.", "The page office is closed.", "Hey James, dinner is ready.", "Hey Charles, come here.", "Hey Georges, viens.", "Hey George!", "Hey Charlie, look.", "Hey gorgeous.", "Charges are extra.", "Turn the page over.", "", null]) assert.equal(isCalled(t), false, String(t));
});

test("sound over the wire keeps its shape", () => {
  const b = Buffer.alloc(4); b.writeInt16LE(16384, 0); b.writeInt16LE(-32768, 2);
  assert.deepEqual([...samplesOf(b.toString("base64"))], [0.5, -1]);
  assert.equal(samplesOf("").length, 0);
});

test("another name the user gave it is heard, everyday words only after hey", () => {
  const own = { names: ["Zephyr", "seffer"], greeted: ["never"] };
  for (const s of ["Hey Zephyr, open Safari", "zephyr what time is it", "Hey seffer open my notes", "Hey, never open Safari", "Hey Jarvis"]) assert.equal(isCalled(s, own), true, s);
  for (const s of ["never open that", "the zephyr blows", "Zephyrs are winds", "open Safari"]) assert.equal(isCalled(s, own), false, s);
  assert.equal(isCalled("Zephyr, stop"), false); assert.equal(isCalled("(anything", { names: ["(.*"] }), false);
});

test("a name in another script swallows no words, and the process keeps the name", async () => {
  const { setOwn, saysOwn } = await import("../src/voice/called.js");
  assert.equal(isCalled("Это был хороший день Макс", { names: ["Макс"] }), false); assert.equal(isCalled("Hey Макс, привет", { names: ["Макс"] }), true);
  setOwn({ names: ["Zephyr"] }); assert.equal(isCalled("Hey Zephyr"), true); assert.equal(saysOwn("open it, Zephyr"), true);
  setOwn(null); assert.equal(isCalled("Hey Zephyr"), false); assert.equal(saysOwn("Zephyr"), false);
});
