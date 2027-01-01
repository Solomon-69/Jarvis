// 31 December 2026: "a tiger in the forest at sunset" came out as a cartoon goat, made of shapes in the user's own browser.
import test from "node:test";
import assert from "node:assert/strict";
import { wantsDrawing } from "../src/drawing/words.js";
import { asked } from "../src/drawing/asked.js";
import { wantsChange } from "../src/drawing/change.js";
import { instantPlan } from "../src/agent/instant.js";
import { BOARD_NOTE, ownBoard, toolsFor } from "../src/agent/tools.js";
import { runDraw } from "../src/agent/native-tools/draw.js";
import { runPopup } from "../src/agent/native-tools/popup.js";
import { freeformUnasked } from "../src/agent/tools.js";
import { WEIGHTY } from "../src/agent/live/weighty.js";

const TIGER = "a tiger in the forest at sunset";
const find = (n) => ({ notes: "Notes", safari: "Safari", textedit: "TextEdit" })[String(n).toLowerCase()] ?? null;
const calls = (t) => instantPlan(t, { find, os: "darwin" })?.rounds.flat().map((c) => [c.name, c.args]);

test("every way of asking for a picture goes to the drawing tool, clean and with slips", () => {
  for (const words of [
    "Use Excaledra and safari to draw a tiger in the forest at sunset, thanks.", "Page Arvist Um, open a excali draw, and then draw a lion, no, a tiger in the forest at sunset.",
    "Use Exceladraw in Safari to draw a tiger in the forest at sunset.", "Open the X cali draw and draw a tiger in the forest at sunset.", "Draw a tiger in the forest at sunset.", "Um, draw, uh, draw a tiger in, in the forest at sunset.",
    "Open Excalidraw and draw a tiger in the forest at sunset.", "Um, open uh Excali draw and draw a lion, no, a tiger in the forest at sunset.",
    "Go to Excalidraw and draw a tiger in the forest at sunset.", "On Excalidraw, draw a tiger in the forest at sunset.",
    "Draw a tiger in the forest at sunset on Excalidraw in Safari.", "Draw a tiger in the forest at sunset on Excel draw in Safari please.",
    "Open Safari, go to excalidraw.com and draw a tiger in the forest at sunset.", "Use Excalidraw to draw a tiger in the forest at sunset.",
    "Draw a tiger in Excalidraw in the forest at sunset.", "Open the whiteboard and paint a tiger, I mean, a tiger in the forest at sunset.",
    "Make me a picture of a tiger in the forest at sunset.", "Can you make like a picture of a tiger in the forest at sunset?",
    "I want a drawing of a tiger in the forest at sunset.", "So can you draw a tiger in the forest at sunset in Excalidraw for me thanks?",
    "Create an image of a tiger in the forest at sunset.", "Could you do a painting of a tiger in the forest at sunset?",
  ]) assert.deepEqual(calls(words), [["draw_picture", { subject: TIGER, place: "full" }]], words);
});

test("what is no picture for the board stays what it was", () => {
  for (const w of ["Find a picture of a tiger", "Show me a picture of a tiger", "Open Excalidraw and draw a flowchart of the login", "Create an image of the disk", "Make a drawing of my dog", "Open Notes and draw a cat", "Make a picture of a cat in Keynote", "Take a photo of a tiger"]) assert.ok(!JSON.stringify(calls(w) ?? "").includes("draw_picture"), w);
  assert.deepEqual(calls("Take a picture of the screen"), [["mac", { do: "screenshot" }]]);
  assert.deepEqual(wantsDrawing("Draw a tiger on safari"), { subject: "a tiger on safari", place: "full" });
});

test("a new picture asked for beside a drawing is a new one, a change stays a change", () => {
  assert.equal(wantsChange("Now make a picture of a lion"), false);
  assert.equal(wantsChange("make it brighter"), true);
});

test("the AI is given the drawing tool alone, and told never to make the picture itself", () => {
  const names = (t) => toolsFor([{ role: "user", content: t }], { canDraw: true }).map((f) => f.function.name), long = "Draw a tiger that walks slowly through a very old dark forest near a wide river at sunset while birds fly";
  assert.equal(ownBoard([{ role: "user", content: long }], "darwin"), true);
  for (const t of ["Open Notes and draw a cat", "Draw a flowchart of the login", "draw a circle", "Draw a cat on my screen", "Open Notes"]) assert.equal(ownBoard([{ role: "user", content: t }], "darwin"), false, t);
  assert.equal(ownBoard([{ role: "user", content: long }, { role: "user", content: "Draw a cat in Notes" }], "darwin"), false);
  assert.equal(ownBoard([{ role: "user", content: long }], "win32"), false);
  if (process.platform === "darwin") { assert.ok(names(long).includes("draw_picture")); assert.ok(!names(long).includes("draw")); assert.ok(names("Open Notes and draw a cat").includes("draw")); }
  assert.match(BOARD_NOTE, /Never make the picture yourself/); assert.match(BOARD_NOTE, /Never tell the user that it is copied from a photo/);
});

test("without a good picture it thinks one up; when that fails too it says so without a word about photos", async () => {
  let asked = 0;
  const board = () => ({ closed: false, tell() {}, ready: Promise.resolve(), next: async () => null, on() {} }), rt = { designer: { ask: async () => { asked++; return ""; } } };
  for (const subject of ["a clockwork tiger", "a dragon", "a an dragon"]) assert.match((await runDraw({ subject }, { rt, program: "x", open: board, find: async () => [], get: async () => null })).text, /^error: I can't draw (?:clockwork tiger|dragon) well enough right now/);
  assert.equal(asked, 3);
});

test("No Thanks is a button's name, and a press that is corrected presses the second one", () => {
  for (const t of ["Press No Thanks.", "Press no, thank you.", "Click no thanks please"]) assert.match(JSON.stringify(calls(t)), /^\[\["press_here",\{"name":"no thank(?:s| you)"\}\]\]$/, t);
  assert.deepEqual(calls("Press save thanks"), [["press_here", { name: "save" }]]);
  assert.deepEqual(calls("Press sign up, no, not now."), [["press_here", { name: "not now" }]]);
  assert.deepEqual(calls("Click Bold, I mean, click Italic"), [["press_here", { name: "Italic" }]]);
  assert.deepEqual(calls("Tap Library, sorry, Search."), [["press_here", { name: "Search" }]]);
  assert.deepEqual(calls("Press no on the pop-up"), [["system_popup", { action: "press", button: "no" }]]);
  assert.ok(WEIGHTY.test("press sign up"));
});

test("a press with no pop-up open is no success, and no inner instruction is spoken", async () => {
  const r = await runPopup({ action: "press", button: "no" }, { rt: { engine: { x: { popups: async () => [] } } } });
  assert.match(r.text, /^error: no pop-up/);
});

test("“show me a drawing of …” asks for a drawing; “show me a picture of …” does not (round draw-rest-a, 31 Dec 2026)", () => {
  assert.equal(asked("Show me a drawing of a golden retriever."), "draw a golden retriever.");
  assert.equal(asked("Show me a picture of a tiger"), "Show me a picture of a tiger");
});

test("a change that turns out to be another picture is drawn at once, not handed back to the user (round draw-rest-a, 31 Dec 2026)", async () => {
  const rt = { drawn: { fresh: "a mountain lake with trees around it", failed: "Say …", board: { closed: true } } };
  let opened = 0;
  const r = await runDraw({ change: "Please draw a mountain lake with trees around it." }, { rt, program: "/nowhere", find: async () => [], get: async () => null, open: () => { opened++; throw new Error("opened"); } }).catch((e) => ({ text: String(e.message) }));
  assert.equal(rt.drawn.fresh, null);
  assert.ok(opened === 1 || !/no drawing on the screen/.test(r.text), r.text);
});

test("begun, broken off and begun again: the last beginning counts, however “no wait” was heard (round draw-series-a, 31 Dec 2026)", () => {
  for (const w of ["Try again, draw no weight, draw a lion.", "Try again, draw a, no wait, draw a lion.", "Draw a, sorry, draw a lion"]) assert.equal(wantsDrawing(w)?.subject, "a lion", w);
  assert.equal(wantsDrawing("Draw a dog. No wait, draw a cat.")?.subject, "a cat");
  assert.equal(wantsDrawing("draw a horse, wait no, a sailing boat on the sea")?.subject, "a sailing boat on the sea");
});

test("a request in two sentences is a request for a picture, and never ends in Freeform (Solomon, 1 January 2027)", () => {
  const subject = (t) => wantsDrawing(t)?.subject;
  assert.equal(subject("Hey, draw this. Draw Chris Hemsworth shirtless."), "Chris Hemsworth shirtless"); // as it was said: the AI got it, and opened Freeform
  assert.equal(subject("Hey Jarvis, can you draw something for me? Draw a red fox."), "a red fox");
  assert.equal(subject("I want a drawing. Draw the Eiffel Tower"), "the Eiffel Tower");
  assert.equal(subject("Okay, let's draw something. Make a picture of a lion."), "a lion");
  assert.equal(subject("Draw me something, a lion"), "a lion");
  assert.equal(subject("Can you draw something for me. I want a hedgehog"), "a hedgehog"); // the thing is only named: the AI drew it from lines
  assert.equal(subject("I want a drawing. How about the Golden Gate Bridge at sunset?"), "the Golden Gate Bridge at sunset");
  assert.equal(subject("Hey Jarvis, can you paint something? A bowl of fruit."), "a bowl of fruit".replace("a b", "A b"));
  for (const t of ["I like to draw. Maybe a coffee first", "Can you draw something for me. Make it a nice one", "Help me. I want a hedgehog"]) assert.equal(wantsDrawing(t), null, t);
  assert.deepEqual(wantsDrawing("In this same tab can you draw A McLaren P1."), { subject: "A McLaren P1", place: "full", there: true });
  assert.deepEqual(wantsDrawing("On the same whiteboard, draw a cat"), { subject: "a cat", place: "full", there: true });
  for (const t of ["Open Notes. Draw a cat", "My dog is sick. Draw a cat", "Draw a cat. Then draw a dog.", "Hey draw this. Draw a flowchart"]) assert.equal(wantsDrawing(t), null, t);
});

test("the AI opens Freeform only when the user names it", () => {
  const said = ["Could you put a dragon on paper for me, as a drawing"];
  assert.equal(freeformUnasked("open_app", { app: "Freeform" }, said), true);
  assert.equal(freeformUnasked("act", { steps: [{ open: "Freeform" }] }, ["draw the harbour where the old boats lie, as you think best"]), true);
  assert.equal(freeformUnasked("open_app", { app: "Freeform" }, ["Open Freeform and put a yellow note on it"]), false);
  assert.equal(freeformUnasked("open_app", { app: "Free Form" }, ["open free form"]), false);
  assert.equal(freeformUnasked("type_text", { text: "Ideas: Freeform, Notes" }, ["write down apps for a mind map"]), false);
  assert.equal(freeformUnasked("open_app", { app: "Notes" }, said), false);
  assert.equal(freeformUnasked("open_app", { app: "Freeform" }, ["Draw a tiger, not in Freeform"]), true);
  assert.equal(freeformUnasked("open_app", { app: "Freeform" }, ["Open Freeform", "now draw a big cat for me"]), true, "named for something earlier");
  assert.equal(freeformUnasked("open_app", { app: "Freeform" }, ["Open Freeform", "add a yellow note to it"]), false);
  for (const command of ["open -a Freeform", "open -g -a 'Freeform'", "open /System/Applications/Freeform.app"]) assert.equal(freeformUnasked("run", { command }, said), true, command);
});

test("'not in Freeform' asks for the whiteboard, as any other drawing", () => {
  for (const t of ["Draw a tiger, not in Freeform", "Draw a tiger but don't use Freeform", "Draw a tiger without Freeform please", "Don't open Freeform, draw a tiger", "Draw a tiger. Don't draw it in Free Form."]) {
    const w = wantsDrawing(t); assert.equal(w?.subject, "a tiger", t); assert.equal(w.instead, undefined, t);
  }
});
