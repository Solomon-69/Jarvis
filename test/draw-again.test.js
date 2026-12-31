// "Draw it again", a picture that was refused, Freeform by name, and one thing alone in the picture (31 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { againCall, wantsAgain } from "../src/drawing/again.js";
import { isName, isOne, wantsDrawing } from "../src/drawing/words.js";
import { findPictures, named } from "../src/drawing/pictures.js";
import { choose, runDraw } from "../src/agent/native-tools/draw.js";
import { instantPlan } from "../src/agent/instant.js";

const drew = (subject = "a tiger in the woods", place = "full") => ({ askedToDraw: { subject, place, at: Date.now() } });

test("a refused picture is drawn anew, with the last subject when none is said", () => {
  for (const t of ["draw it again", "Try again.", "No, not that.", "that's not a tiger, draw it again", "That's not a tiger", "draw another one", "wrong picture", "I don't like it, make a new one", "draw it again with another photo", "Redraw it please", "again"])
    assert.deepEqual(againCall(drew(), t, "draw a tiger in the woods"), { name: "draw_picture", args: { again: true, subject: "a tiger in the woods", place: "full" } }, t);
  for (const [t, subject] of [["no, not that, a real tiger", "a real tiger"], ["try again, draw a lion", "a lion"], ["not a tiger, a lion", "a lion"], ["that's Tiger Woods, not a tiger", "a tiger"], ["No, not that, Tiger Woods golfing", "Tiger Woods golfing"], ["That's not Tiger Woods, draw a photo of Tiger Woods golfing", "Tiger Woods golfing"]])
    assert.equal(againCall(drew(), t, "draw a tiger")?.args.subject, subject, t);
});
test("a change, another task or an old drawing is no wish for a new picture", () => {
  for (const t of ["no", "stop", "make it bigger", "no, a red one", "give him a hat", "take that away again", "no, not so dark", "draw it", "paint it again as a pencil drawing", "that's not right, open Safari", "that's nice", "it's not working", "what time is it"]) assert.equal(wantsAgain(t), null, t);
  assert.equal(againCall(drew(), "try again", "open Safari"), null);
  assert.ok(againCall(drew(), "draw it again", "what time is it"));
  assert.equal(againCall({ askedToDraw: { subject: "a tiger", at: Date.now() - 3600_000 } }, "draw it again", "draw a tiger"), null);
  assert.equal(againCall({}, "draw it again"), null);
});
test("words before draw, a misheard draw and Freeform reach the photo way", () => {
  for (const t of ["Okay draw a tiger", "Ok, so draw a tiger", "Drew a tiger.", "Drawer a tiger", "Draw. A tiger.", "Okay, drew a tiger.", "Yes, draw a tiger"]) assert.match(wantsDrawing(t)?.subject ?? "", /^a tiger$/i, t);
  for (const t of ["draw a tiger in Freeform", "open Freeform and draw a tiger", "Open free form and draw me a tiger"]) {
    assert.deepEqual(wantsDrawing(t), { subject: "a tiger", place: "full", instead: "Freeform" }, t);
    assert.equal(instantPlan(t, { os: "darwin", find: () => null })?.rounds[0][0].name, "draw_picture", t);
  }
  for (const t of ["I drew a tiger yesterday", "my son drew a tiger", "Draw my dog", "The drawer is open", "draw a flow chart in Freeform", "draw a circle in Freeform", "open Notes and draw a cat"]) assert.equal(wantsDrawing(t), null, t);
});
test("a name is told from a thing, and one alone from several", () => {
  for (const t of ["Tiger Woods golfing", "Big Ben", "Vincent van Gogh"]) assert.ok(isName(t), t);
  for (const t of ["a tiger in the woods", "tigers", "A tiger"]) assert.ok(!isName(t), t);
  for (const t of ["a tiger", "the queen", "Tiger Woods golfing"]) assert.ok(isOne(t), t);
  for (const t of ["tigers", "a dog and a cat", "a man with his son", "a family", "two lions"]) assert.ok(!isOne(t), t);
});
test("a photo with somebody else in it comes after one of the subject alone, and a person is looked for as one", async () => {
  const p = (url, more) => ({ url, title: "Tiger Woods", width: 2000, height: 1500, score: 1, ...more }), told = [];
  const board = { next: async () => ({ scores: [5, 1, 9], other: [false, false, true], company: [true, false, false] }), tell: (m) => told.push(m) };
  const r = await choose(board, "Tiger Woods golfing", { find: async () => [p("two", { person: true }), p("alone"), p("animal")], get: async (x) => Buffer.from(x.url), stock: () => null });
  assert.equal(r.picture.url, "alone");
  assert.deepEqual([told[0].person, told[0].name, told[0].alone], [true, true, true]);
});
test("drawn anew it takes another photo, does not go on with the paused one, and says why it is not Freeform", async () => {
  const pictures = ["one", "two"].map((url, i) => ({ url, title: "Tiger", from: "Wikimedia Commons", width: 2000, height: 1500, score: 2 - i })), rt = { log() {} }, told = [];
  const open = () => ({ closed: false, on() {}, tell: (m) => told.push(m), next: async (e) => (e === "looked" ? { scores: [0, 0] } : { event: "done", seconds: 3 }) });
  const o = { rt, program: "x", open, find: async () => pictures, get: async (p) => Buffer.from(p.url) };
  const first = await runDraw({ subject: "a tiger", instead: "Freeform" }, o);
  assert.match(first.text, /Excalidraw, because I can't draw well in Freeform yet/);
  rt.drawing = { ...(rt.drawing ?? rt.drawn), paused: true };
  assert.doesNotMatch((await runDraw({ again: true }, o)).text, /^error/);
  assert.deepEqual([...rt.drawnFrom], ["one", "two"]);
  assert.equal(rt.askedToDraw.subject, "a tiger");
});
test("a picture for a name carries the whole name", () => {
  for (const [t, s] of [["File:TigerWoodsOct2011.jpg", "Tiger Woods golfing"], ["File:Clock Tower - Big Ben, London.jpg", "Big Ben"], ["Lionel Messi (cropped)", "Lionel Messi"]]) assert.ok(named(t, s), t);
  for (const [t, s] of [["Ben&Ben", "Big Ben"], ["File:Bengal tiger.jpg", "Tiger Woods"]]) assert.ok(!named(t, s), t);
});
test("when nobody is alone in any photo, the kept one is taken, else busy sites are asked once more", async () => {
  const p = (url) => ({ url, title: "Tiger Woods", width: 2000, height: 1500, score: 1 }), get = async (x) => Buffer.from(x.url), tell = () => {};
  const board = (...company) => ({ next: async () => ({ scores: [1], company: [company.shift()] }), tell });
  const kept = await choose(board(true), "a dog", { find: async () => [{ ...p("two"), title: "Dog" }], get });
  assert.match(kept.picture.from, /kept in Jarvis/);
  let n = 0;
  const find = async (_s, { failed }) => { if (!n++) { failed.push("answer 429"); return [p("two")]; } return [p("alone")]; };
  assert.equal((await choose(board(true, false), "Tiger Woods", { find, get, pause: 1 })).picture.url, "alone");
  const only = await choose(board(true, true), "Tiger Woods", { find: async () => [p("two")], get });
  assert.ok(only.picture.company);
});
test("a name's own portrait comes from Wikidata, which also knows who is a person", async () => {
  const asked = [], json = (j) => ({ ok: true, status: 200, json: async () => j });
  const fetch = async (u) => {
    asked.push(String(u));
    if (/wikidata/.test(u)) return json({ entities: { Q1: { claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q5" } } } }], P18: [{ mainsnak: { datavalue: { value: "Golfer 2019.jpg" } } }] } } } });
    if (/titles=File/.test(u)) return json({ query: { pages: [{ title: "File:Golfer 2019.jpg", imageinfo: [{ mime: "image/jpeg", url: "https://upload.wikimedia.org/g.jpg", thumburl: "https://upload.wikimedia.org/thumb/g.jpg/1920px-g.jpg", width: 1200, height: 1500 }] }] } });
    return json({ query: { pages: [] }, results: [], type: "none" });
  };
  const [p] = await findPictures("Tiger Woods golfing", { fetch });
  assert.deepEqual([p.title, p.person, p.sure], ["Tiger Woods", true, true]);
  assert.ok(asked.some((u) => /titles=Tiger\+Woods&/.test(u)));
});

test("“try again” means the picture also when the words that led to it were heard badly (round draw-series-a, 31 Dec 2026)", () => {
  const last = "Page Arvest. Draw a cat in free form.";
  const rt = { askedToDraw: { subject: "a cat", place: "full", at: Date.now(), said: last } };
  assert.equal(againCall(rt, "That's not a cat. Try again.", last)?.args.subject, "a cat");
  assert.equal(againCall({ askedToDraw: { ...rt.askedToDraw, said: "Draw a cat." } }, "Try again.", "Open Safari"), null);
});
