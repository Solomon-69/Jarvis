// Any manner of painting: the words that name one, what Claude says of it, and the same picture painted again that way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { wantsDrawing } from "../src/drawing/words.js";
import { sure, wantsChange } from "../src/drawing/change.js";
import { styleOf, styleWish } from "../src/drawing/style.js";
import { howDrawn } from "../src/drawing/how.js";
import { runDraw } from "../src/agent/native-tools/draw.js";

test("a manner is taken out of what is to be drawn", () => {
  for (const [words, subject, style] of [
    ["Draw a parrot in the style of Van Gogh", "a parrot", "Van Gogh"], ["Draw a parrot in Van Gogh style", "a parrot", "Van Gogh"], ["draw me a parrot in van Gogh's style please", "a parrot", "van Gogh"],
    ["Paint a harbour like Monet", "a harbour", "Monet"], ["paint a harbour the way Monet would paint it", "a harbour", "Monet"], ["Draw a horse as a pencil drawing", "a horse", "a pencil drawing"],
    ["draw a cat in charcoal", "a cat", "charcoal"], ["Draw a lion as a mosaic on the left half of the screen", "a lion", "a mosaic"], ["paint an oil painting of a ship", "a ship", "an oil painting"],
    ["Draw a watercolour of a lighthouse", "a lighthouse", "a watercolour"], ["draw an owl like a comic", "an owl", "a comic"], ["Draw a Van Gogh style parrot", "parrot", "Van Gogh"],
    ["draw a bridge in the style of an old Japanese print", "a bridge", "an old Japanese print"], ["Sketch a dog in pop art style", "a dog", "pop art"],
  ]) { const w = wantsDrawing(words); assert.equal(w?.subject, subject, words); assert.equal(w.style, style, words); }
  assert.equal(wantsDrawing("Draw a lion as a mosaic on the left half of the screen").place, "left");
  assert.equal(wantsDrawing("draw something in the style of Picasso", { pick: () => 0 }).subject, "a tiger");
});

test("words that only sound like a manner stay with the subject", () => {
  for (const w of ["Draw a red fox in the snow", "draw a man who looks like Einstein", "Draw an old man in Paris", "Paint a picture of a sunset over the sea", "draw a very realistic picture of a lion", "Draw a girl with a red balloon", "draw a cat like a real one", "Draw a glass of water", "draw a boat in a good way"]) {
    assert.equal(wantsDrawing(w)?.style, undefined, w);
  }
});

test("the same picture in another manner is told from a change to it", () => {
  for (const [words, style] of [
    ["Make the same image in Van Gogh style", "Van Gogh"], ["make the same image in the style of Van Gogh", "the style of Van Gogh"], ["Now the same picture as a pencil drawing", "a pencil drawing"], ["Paint it like Monet", "Monet"],
    ["Turn it into a comic", "a comic"], ["Turn it into pop art", "pop art"], ["make it look like a mosaic", "a mosaic"], ["Can you draw the same thing in watercolour please?", "watercolour"], ["do it again in the style of a Japanese print", "a Japanese print"],
    ["Now paint it the way Picasso would have painted it", "Picasso"], ["redo that in charcoal", "charcoal"], ["I want the same picture in pop art style", "pop art"], ["how about in the style of Rembrandt", "Rembrandt"], ["make a Van Gogh version of it", "Van Gogh"],
  ]) { const s = styleWish(words); assert.ok(s && (s === style || `the style of ${s}` === style), `${words}: ${s}`); assert.ok(wantsChange(words), words); assert.match(sure(words), /again that way/); }
  for (const w of ["Give him a hat", "make it brighter", "make the sky darker", "put a moon in the sky", "add a ship like the Titanic", "make him look like a king", "write it in pencil in my notes", "open Notes in dark style", "make the same thing bigger", "draw a dog", "make a bigger version of it", "make a better version"]) assert.equal(styleWish(w), null, w);
});

test("what Claude says of a manner is kept within its bounds, whatever comes", () => {
  const s = styleOf('Here: {"mark":"dashes","size":7,"length":-1,"colourful":9,"angle":-45,"palette":["#112233","red","445566"],"ink":"#000000","paper":"white","say":"thick strokes","name":"the style of Van Gogh"}');
  assert.deepEqual(s, { mark: "dashes", size: 1, length: 0, colourful: 3, angle: -45, palette: ["#112233", "445566"], ink: "#000000", say: "thick strokes", name: "the style of Van Gogh" });
  assert.deepEqual(styleOf('{"none":true}'), { none: true });
  for (const bad of ["", null, "I can't", '{"mark":"glitter"}', "{broken"]) assert.equal(styleOf(bad), null);
});

const picture = { title: "Parrot", url: "u1", from: "Commons", score: 1 }, GOGH = '{"mark":"dashes","size":0.7,"say":"thick strokes","name":"the style of Van Gogh"}';
function board() {
  const b = new EventEmitter();
  return Object.assign(b, {
    closed: false, told: [],
    next: (...events) => new Promise((ok) => { const on = (e) => { if (!events.includes(e.event) && e.event !== "closed") return; b.off("event", on); ok(e); }; b.on("event", on); }),
    tell(o) {
      b.told.push(o);
      const say = (e) => setImmediate(() => b.emit("event", e));
      if (o.letters) say({ event: "letters", words: [] }); if (o.look) say({ event: "looked", scores: o.look.map(() => 1), other: [] });
      if (o.picture) say({ event: "done" });
      if (o.whole) say({ event: "whole", pictures: [Buffer.from("changed").toString("base64")] });
    },
  });
}
const world = (answers) => {
  const boards = [], rt = { log() {}, styler: { asked: [], ask(words) { this.asked.push(words); return Promise.resolve(answers.shift() ?? null); } } };
  let searched = 0;
  return { rt, boards, searches: () => searched, deps: { rt, program: "p", open: () => { const b = board(); boards.push(b); return b; }, find: async () => { searched++; return [picture]; }, get: async () => Buffer.from("photo") } };
};

test("a picture is painted in the manner, and the same one again in another, with what was changed in it and without a new photo", async () => {
  const w = world([GOGH, "nonsense", '{"mark":"hatching","name":"pencil"}']);
  assert.equal((await runDraw({ subject: "a parrot", style: "Van Gogh" }, w.deps)).text, "ok: Here is your parrot in the style of Van Gogh.");
  const sent = w.boards[0].told.find((o) => o.picture);
  assert.equal(sent.style.mark, "dashes");
  assert.match(howDrawn(w.rt.drawn), /In the style of Van Gogh: with thick strokes\./);
  const r = await runDraw({ style: "a pencil drawing", same: true }, w.deps); // the first answer was no use: asked once more
  assert.equal(r.text, "ok: Here is your parrot in pencil.");
  assert.equal(w.searches(), 1);
  assert.equal(Buffer.from(w.boards[1].told.find((o) => o.picture).picture, "base64").toString(), "changed");
  assert.ok(!w.boards[0].closed);
});

test("no manner after all: drawn as always; not understood, or nothing on the screen: said so", async () => {
  const w = world(['{"none":true}']);
  assert.equal((await runDraw({ subject: "a dog", style: "Lassie" }, w.deps)).text, "ok: Here is your dog.");
  assert.equal(w.boards[0].told.find((o) => o.picture).style, undefined);
  assert.match((await runDraw({ subject: "a dog", style: "Zork" }, w.deps)).text, /^error: I could not work out how “Zork” looks/);
  assert.match((await runDraw({ style: "Monet", same: true }, world([]).deps)).text, /^error: there is no drawing on the screen/);
});
