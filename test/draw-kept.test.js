// The drawing is Excalidraw's own, to be changed by hand; Jarvis saves it by itself, and draws on the board that is open when asked (Solomon, 31 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { DrawingBoard } from "../src/drawing/board.js";
import { wantsDrawing } from "../src/drawing/words.js";
import { keptAs, runDraw } from "../src/agent/native-tools/draw.js";

function pretend() {
  const told = [], child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), unref() {} });
  const say = (e) => child.stdout.write(`${JSON.stringify(e)}\n`);
  child.stdin.on("data", (d) => { for (const l of String(d).split("\n").filter(Boolean)) { const a = JSON.parse(l); told.push(a); if (a.letters) say({ event: "letters", words: [] }); if (a.look) say({ event: "looked", scores: [2, 1] }); if (a.picture) { say({ event: "first" }); say({ event: "done", strokes: 4000 }); } } });
  let opened = 0;
  return { told, get opened() { return opened; }, open: (program, args) => { opened += 1; return new DrawingBoard(program, args, { launch: () => child }); } };
}
const sources = { program: "x", folder: "/kept", find: async () => [{ title: "One", url: "1", score: 3, from: "Openverse" }, { title: "Two", url: "2", score: 2, from: "Openverse" }], get: async (p) => Buffer.from(`photo ${p.url}`) };

test("the open board is meant by many words, and only by them", () => {
  for (const [said, subject] of [["Draw a tiger in the open tab", "a tiger"], ["draw Shrek in the same window", "Shrek"], ["Draw a lighthouse in the Excalidraw tab that is already open", "a lighthouse"], ["draw a cat there", "a cat"], ["Draw me a red fox in the existing tab please", "a red fox"], ["Draw a parrot in the open Excalidraw tab in portrait", "a parrot"], ["draw the Mona Lisa in my Excalidraw tab", "the Mona Lisa"], ["draw a dog in my tab", "a dog"], ["Draw a parrot on my drawing board", "a parrot"]]) {
    const w = wantsDrawing(said); assert.equal(w?.subject, subject, said); assert.equal(w.there, true, said);
  }
  for (const said of ["draw a tiger", "draw a tiger in excalidraw", "draw the open window of a house", "draw a cat sitting there on a wall"]) assert.equal(wantsDrawing(said)?.there, undefined, said);
});

test("every drawing gets a file of its own, named after what it shows", () => {
  const now = new Date(2026, 11, 31, 18, 4, 9);
  assert.equal(keptAs("a red fox", { now, folder: "/kept" }), "/kept/A red fox 2026-12-31 18.04.09");
  assert.equal(keptAs("../../etc: pass/wd", { now, folder: "/kept" }), "/kept/Etc pass wd 2026-12-31 18.04.09");
  assert.equal(keptAs("", { now, folder: "/kept" }), "/kept/Drawing 2026-12-31 18.04.09");
  assert.match(keptAs("a fox"), /\/Pictures\/Jarvis Drawings\/A fox /);
});

test("the board is told where to keep the drawing, and the open one is drawn on again", async () => {
  const b = pretend(), rt = {};
  assert.match((await runDraw({ subject: "a red fox" }, { rt, open: b.open, ...sources })).text, /^ok/);
  assert.match(b.told.find((a) => a.picture).save, /^\/kept\/A red fox \d{4}-/);
  assert.match((await runDraw({ subject: "a tiger", there: true }, { rt, open: b.open, ...sources })).text, /^ok/);
  assert.equal(b.opened, 1, "no second window"); assert.equal(b.told.filter((a) => a.picture).length, 2); assert.ok(!b.told.some((a) => a.close));
  assert.match((await runDraw({ subject: "an owl" }, { rt, open: b.open, ...sources })).text, /^ok/); assert.equal(b.opened, 2, "without the words a window of its own");
});

test("with no board open, “in the open tab” opens one", async () => {
  const b = pretend();
  assert.match((await runDraw({ subject: "a tiger", there: true }, { rt: {}, open: b.open, ...sources })).text, /^ok/); assert.equal(b.opened, 1);
});
