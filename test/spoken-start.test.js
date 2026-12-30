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

test("who pauses for a second after the name loses nothing of the first word", async () => {
  // The detector notices a voice 0.15 s after it began. 5 = the name, 7 = the request, 0 = quiet.
  for (const pause of [0.8, 0.95, 1.0, 1.05, 1.1, 1.3, 2]) {
    const heard = [], W = 512, sec = (n) => Math.round((n * 16000) / W); let at = 0;
    const s = new Spoken({ decode: (x, { settled }) => { if (settled) heard.push(x.filter((v) => v === 7).length); return "x"; }, clock: () => at, result() {} });
    const line = [...Array(sec(0.7)).fill(5), ...Array(sec(pause)).fill(0), ...Array(sec(1)).fill(7), ...Array(sec(1.2)).fill(0)], late = sec(0.15);
    for (let i = 0; i < line.length; i++) { at += 32; s.feed(new Float32Array(W).fill(line[i]), line[i] !== 0 && line[Math.max(0, i - late)] !== 0 || (i > 2 && line[i - 3] !== 0 && line[i] === 0)); }
    await s.close(); assert.equal(Math.max(...heard), sec(1) * W, `after a pause of ${pause} s`);
  }
});
