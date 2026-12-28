// look-up/meanwhile.js: the search answers at once, the places' own pages come with the answer to the next call, and no task ends before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { goOn, isWritten, quietAgain, told, waiting } from "../src/agent/look-up/meanwhile.js";
import { newsOf, unread } from "../src/agent/look-up/pages.js";
import { saidOf } from "../src/agent/look-up/brief.js";

test("the words come once, only when they are there, and only for the task that asked", async () => {
  const rt = {}, run = {}, other = {}; let done;
  goOn(rt, run, new Promise((r) => { done = r; }));
  assert.equal(waiting(rt, run), ""); assert.equal(told(rt, run), ""); assert.ok(rt.meanwhile);
  done("news"); await quietAgain(rt);
  assert.equal(waiting(rt, other), ""); assert.equal(waiting(rt, run), "news"); assert.equal(told(rt, run), "news"); assert.equal(told(rt, run), ""); assert.equal(quietAgain(rt), null);
});
test("a page that cannot be read stops nothing", async () => {
  const said = [], rt = { log: (s) => said.push(s) }, run = {};
  await goOn(rt, run, Promise.reject(new Error("no window")));
  assert.equal(told(rt, run), ""); assert.match(said[0], /no window/);
});
test("only a task that writes something goes ahead", () => {
  for (const s of ["make a page in TextEdit with a table", "write both answers on a page", "put it all in a list"]) assert.ok(isWritten([s]), s);
  for (const s of ["when is the zoo open and what does it cost", "how tall is K2"]) assert.ok(!isWritten([s]), s);
});
test("only what is new is told of the pages", () => {
  const page = { text: "x", url: "https://zoo.example", facts: ["adult price"], found: ["Adult: €20 | Sundays: €22"] }, o = { name: "Zoo", pages: [page] };
  assert.equal(newsOf(o, saidOf(["Adult: €20"]), 1), "1. Zoo\n   https://zoo.example\n   adult price: Sundays: €22");
  assert.equal(newsOf(o, saidOf(["Adult: €20 | Sundays: €22"]), 1), null);
});
test("a place whose own page was never read is named with its address", () => {
  assert.deepEqual(unread([{ name: "Zoo", pages: [{ url: "https://zoo.example", text: "" }] }, { name: "Mill", pages: [{ url: "https://mill.example", text: "Open" }] }, { name: "Inn", pages: [] }]), [{ name: "Zoo", urls: ["https://zoo.example"] }, { name: "Inn", urls: [] }]);
});
