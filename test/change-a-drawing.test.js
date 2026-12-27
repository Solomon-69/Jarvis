// A drawing that is changed by voice while it is made: what is there stays, and rows of presses and lines lose no time between them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";
import { FakeExecutor } from "./fake-llm.js";
import { undoesTooMuch } from "../src/fast/undo.js";
import { fastAct, segments } from "../src/fast/plan.js";
import { View } from "../src/fast/view.js";

test("a change does not take the whole drawing back", () => {
  const said = ["Draw a mountain with a gate in front of it", "Add a big orange sun and make the gate twice as big"], z = (repeat) => ({ key: "cmd+z", ...(repeat && { repeat }) });
  assert.match(undoesTooMuch(z(30), [], said), /^not run: 30 steps back .* also what the user made before/);
  assert.equal(undoesTooMuch(z(), [], said), null); assert.equal(undoesTooMuch(z(5), [{ key: "r" }], said), null, "a slip is taken back");
  assert.match(undoesTooMuch(z(2), [z(), z(3)], said), /^not run: 6 steps/, "also in small portions");
  assert.equal(undoesTooMuch(z(2), [z(4), { drag: {} }], said), null, "something was done in between");
  assert.equal(undoesTooMuch({ key: "z" }, [], said), null); assert.equal(undoesTooMuch({ key: "cmd+shift+z", repeat: 30 }, [], said), null);
  for (const words of ["undo everything", "No, start over", "take it all back", "do it again from scratch", "Efface tout"]) assert.equal(undoesTooMuch(z(30), [], [...said, words]), null, words);
});

test("an act that begins with taking everything back presses nothing at all", async () => {
  const sent = [], x = { ax: async () => "0 standard window Drawing", settled: async () => "0 standard window Drawing", key: async (_a, k, n) => { sent.push([k, n]); return n ?? "ok"; } }, engine = new Engine(x, null);
  const run = { said: ["Make the gate twice as big"], did: [], inbox: [], execute: async (_n, args) => { const r = await engine.plan(args); return { content: [{ type: "text", text: JSON.stringify(r) }], isError: !r.ok }; }, reply: () => ({ content: [{ type: "text", text: "" }] }) };
  const act = () => fastAct(run, { app: "Safari", steps: [{ key: "cmd+z", repeat: 30 }, { key: "r" }] }, new View()).then((r) => r.content[0].text);
  assert.match(await act(), /not run: 30 steps back/); assert.deepEqual(sent, []);
  run.said.push("No, start over"); await act(); assert.deepEqual(sent.map(([k]) => k), ["cmd+z", "r"]);
});

test("points named in one step are a row: the first and the last are looked at in full, those between are quick", () => {
  const spots = [[1, 1], [2, 2], [3, 3], [4, 4]];
  assert.deepEqual(segments("Safari", [{ press: spots }]).list[0].steps, [{ click: [1, 1] }, { click: [2, 2], row: true }, { click: [3, 3], row: true }, { click: [4, 4] }]);
  assert.ok(!JSON.stringify(segments("Safari", [{ press: [14, 15, 16, 17] }, { press: ["A", "B", "C"] }, { press: [[1, 1], [2, 2], [3, 3]], button: "right" }, { press: [1, 1] }])).includes("row"), "names, numbers, menus and single presses are not");
});

test("a row press tells the executor so, and leaves the page a moment", async () => {
  const x = new FakeExecutor(), got = []; x.click = async (_a, at, opts) => { got.push([at, opts]); return "ok"; };
  const from = Date.now(), r = await new Engine(x, null).plan({ app: "Safari", steps: [{ click: [1, 1] }, { click: [2, 2], row: true }, { click: [3, 3], row: true }, { click: [4, 4] }], state: "none" });
  assert.equal(r.ok, true); assert.deepEqual(got, [[[1, 1], undefined], [[2, 2], { seen: true }], [[3, 3], { seen: true }], [[4, 4], undefined]]);
  assert.ok(Date.now() - from >= 210);
});

test("lines of one plan share the canvas found before the first of them", async () => {
  const x = new FakeExecutor(); let looks = 0, h = 0; const drawn = [];
  x.lastSize = () => ({ width: 640, height: 400 }); x.hash = async () => String(h);
  x.frame = async () => { looks++; return Buffer.from("not a picture"); };
  x.drawFront = async (_a, lines) => { h++; drawn.push(lines); return 1; };
  const r = await new Engine(x, null).plan({ app: "Notes", steps: [{ draw: [[[10, 10], [90, 90]]] }, { key: "o" }, { draw: [[[20, 20], [80, 20]]] }], state: "none" });
  assert.equal(r.ok, true); assert.equal(drawn.length, 2); assert.equal(looks, 1);
});
