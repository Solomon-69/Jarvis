import assert from "node:assert/strict";
import { test } from "node:test";
import { howAsked, howDrawn } from "../src/drawing/how.js";

const photo = { title: "Chinstrap penguin", by: "A. Painter", from: "Wikimedia Commons" };

test("asked how it drew, Jarvis knows the drawing is meant", () => {
  const rt = { drawn: { picture: photo, at: Date.now() } };
  for (const w of ["How did you draw the penguin?", "How did you draw that?", "How did you paint it so well?", "Did you copy a photo?", "How was it drawn?", "Which photo did you use?", "How are you drawing this?"]) assert.ok(howAsked(rt, w), w);
  for (const w of ["Draw a penguin", "How do you spell penguin?", "How was the match?", "What time is it?", "Give it a red scarf", "How do I draw a circle in Freeform?", "Did you use it?"]) assert.equal(howAsked(rt, w), null, w);
  assert.equal(howAsked({}, "How did you draw that?"), null, "nothing was drawn");
  assert.equal(howAsked({ drawn: { picture: photo, at: Date.now() - 2 * 3_600_000 } }, "How did you draw that?"), null, "long ago");
});

test("the answer is the truth: a copied photo, a picture thought up, or a change of its own", () => {
  assert.match(howDrawn({ picture: photo }), /copied a free photo.*Chinstrap penguin.*A\. Painter.*Wikimedia Commons/);
  assert.doesNotMatch(howDrawn({ picture: photo }), /isn't in the photo/);
  assert.match(howDrawn({ picture: photo, wishes: ["Give it a red scarf"] }), /isn't in the photo/);
  assert.match(howDrawn({ picture: { own: true } }), /found no good photo.*thought the picture up myself/);
});
