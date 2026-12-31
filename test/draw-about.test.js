import test from "node:test";
import assert from "node:assert/strict";
import { aboutAsked, aboutSaid } from "../src/drawing/about.js";

const it = { subject: "Shrek", bytes: Buffer.from([0xff, 0xd8, 1, 2]), board: { closed: false }, at: Date.now() };

test("a question about the finished drawing is known as one, other words are not", () => {
  for (const w of ["What is the picture about?", "What is in the picture?", "What's in the drawing?", "Who is in the picture?", "Describe the drawing", "Tell me about the painting", "What did you draw?", "What does the picture show?", "What's that?", "Who is that?", "What is in it?"]) assert.equal(aboutAsked({ drawn: it }, w), it, w);
  for (const w of ["What time is it?", "Draw a picture of a cat", "Give him a hat", "What's the weather in Paris?", "Open the picture folder", "Who is the president of France?"]) assert.equal(aboutAsked({ drawn: it }, w), null, w);
  assert.equal(aboutAsked({}, "What is the picture about?"), null, "nothing was drawn");
  assert.equal(aboutAsked({ drawn: { ...it, board: { closed: true } } }, "What is the picture about?"), null, "the board is closed");
  assert.equal(aboutAsked({ drawn: { ...it, at: Date.now() - 2 * 3600_000 } }, "What is the picture about?"), null, "long ago");
});

test("the one who talks gets the picture itself and is told never to name a photo", async () => {
  const got = [], talker = { ask: async (...a) => { got.push(a); return "A green ogre with trumpet ears grins in front of a green wall."; } };
  assert.equal(await aboutSaid(talker, it, "What is in the picture?"), "A green ogre with trumpet ears grins in front of a green wall.");
  assert.equal(got[0][0], "What is in the picture?");
  assert.match(got[0][1], /never say that it is a photo/);
  assert.deepEqual(got[0][2], { data: it.bytes.toString("base64"), mimeType: "image/jpeg" });
});

test("without an answer it still says what it drew", async () => {
  assert.equal(await aboutSaid({ ask: async () => "WORK" }, it, "What is it?"), "It is my drawing of Shrek.");
  assert.equal(await aboutSaid({ ask: async () => { throw new Error("gone"); } }, it, "What is it?"), "It is my drawing of Shrek.");
  assert.equal(await aboutSaid(undefined, it, "What is it?"), "It is my drawing of Shrek.");
});
