// Words far down on a long page (src/fast/passages.js), and a page without them that is not waited for.
import test from "node:test";
import assert from "node:assert/strict";
import { passages } from "../src/fast/passages.js";
import { fastStep } from "../src/fast/steps.js";

const filler = Array.from({ length: 400 }, (_, i) => `Paragraph ${i} is about rivers, stones and weather, and says nothing else.`).join("\n");
const OTTER = `Otter\n${filler}\nThe sea otter dives often. It can hold its breath for more than five minutes,[43] although most dives are shorter. It eats at the surface.\n${filler}\nElevation\n6,190 m\n`;
const opts = { target: async () => 1, on: async () => {} };

test("the sentence around the words, not the page", () => {
  const p = passages(OTTER, ["breath"]);
  assert.match(p, /hold its breath for more than five minutes/); assert.ok(p.length < 260, p); assert.ok(!/Paragraph/.test(p));
  assert.equal(passages(OTTER, ["penguin"]), "");
  assert.match(passages(OTTER, ["elevation"]), /6,190 m/);
});

test("the places with most of the words come first when there is no room for all", () => {
  const many = Array.from({ length: 60 }, (_, i) => `Minutes were taken at meeting ${"abcdefghij"[i % 10]} by the secretary of the club, who wrote them all down.`).join("\n");
  const p = passages(`${many}\nAn otter holds its breath for eight minutes.`, ["breath", "minutes"], 400);
  assert.match(p, /eight minutes/); assert.ok(p.length <= 400);
});

test("read finds what stands below the part the tree shows", async () => {
  const x = { ax: async () => "0 standard window Otter\n\t1 text Value: Otter\n", page: async () => ({ url: "https://en.wikipedia.org/wiki/Otter", loaded: true }), pageText: async () => OTTER };
  const from = Date.now(), note = await fastStep({ x }, "Safari", { read: "breath|submerged" }, opts);
  assert.match(note, /^read: .*five minutes/s); assert.ok(Date.now() - from < 400);
});

test("words that a loaded page does not have are not waited for, and a page that still loads is", async () => {
  const x = { ax: async () => "0 standard window Otter\n\t1 text Value: Otter\n", page: async () => ({ loaded: true }), pageText: async () => "Otter" };
  const from = Date.now(), note = await fastStep({ x }, "Safari", { read: "penguin" }, opts);
  assert.match(note, /nothing on the screen says penguin/); assert.ok(Date.now() - from < 1200, `${Date.now() - from} ms`);
  let n = 0;
  const slow = { ax: async () => (++n < 9 ? "0 standard window\n" : "0 standard window\n\t1 text Value: penguin\n"), page: async () => ({ loaded: n > 8 }), pageText: async () => "" };
  assert.match(await fastStep({ x: slow }, "Safari", { read: "penguin" }, opts), /penguin/);
});
