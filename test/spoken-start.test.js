// The first word of a spoken request must not get lost in the last reading (src/voice/spoken.js withStart).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Spoken, withStart } from "../src/voice/spoken.js";

test("a first word that only the last reading dropped is given back, and nothing else is changed", () => {
  assert.equal(withStart("app is in front.", ["Which app is in", "Which app is in front of the first", "Which app is in front?"]), "Which app is in front?");
  assert.equal(withStart("app is in front.", ["What map is in front?"]), "app is in front."); // other words: the last reading counts
  assert.equal(withStart("front.", ["Which app is in front?"]), "front."); // too much is missing
  assert.equal(withStart("Which app is in front?", ["Which app is in front?"]), "Which app is in front?");
  assert.equal(withStart("", ["Which"]), "");
});

test("the listener gives the whole words as settled and final, and a new utterance remembers nothing of the last", async () => {
  const said = [["Which app is in front?", "app is in front."], ["Jarvis, is it late?", "is it late?"]], out = []; let at = 0, turn = 0;
  const s = new Spoken({ decode: (_, { settled }) => (settled ? said[turn][1] : turn ? "" : said[turn][0]), clock: () => at, result: (text, how) => { if (how.final) out.push(text); } });
  const feed = (n, voice) => { for (let i = 0; i < n; i++) { at += 32; s.feed(new Float32Array(512), voice); } };
  feed(40, true); feed(40, false); turn = 1; feed(40, true); feed(40, false); await s.close();
  assert.deepEqual(out, ["Which app is in front?", "is it late?"]);
});
