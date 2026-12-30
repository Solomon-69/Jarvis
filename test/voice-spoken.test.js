// Live words from a model that reads whole utterances (src/voice/spoken.js).
import test from "node:test";
import assert from "node:assert/strict";
import { Spoken } from "../src/voice/spoken.js";

const W = 512, win = (v) => new Float32Array(W).fill(v);
function run() {
  let t = 0; const out = [];
  const s = new Spoken({ decode: (a) => { const n = a.filter((x) => x > 0).length; return n ? `w${Math.round(n / W)}` : ""; }, result: (text, f) => out.push([text, !!f.settled, !!f.final]), clock: () => t });
  return { s, out, say: (n) => { for (let i = 0; i < n; i++) { t += 32; s.feed(win(1), true); } }, hush: (n) => { for (let i = 0; i < n; i++) { t += 32; s.feed(win(0), false); } } };
}

test("words come while they are said, settle at the first quiet and are final when it lasts", () => {
  const { out, say, hush } = run(); hush(20); say(30);
  assert.ok(out.filter(([x]) => x.startsWith("w")).length >= 2, "partials");
  hush(1); assert.deepEqual(out.at(-1), ["w30", true, false]);
  hush(40); assert.deepEqual(out.at(-1), ["w30", false, true]);
  assert.equal(out.filter((o) => o[2]).length, 1);
});

test("a pause inside an utterance does not cut it in two", () => {
  const { out, say, hush } = run(); say(20); hush(10); say(20); hush(40);
  assert.deepEqual(out.filter((o) => o[2]), [["w40", false, true]]);
});

test("words the app took are not said again; those that follow are kept whole", () => {
  const a = run(); a.say(20); a.hush(5); a.s.taken(); a.hush(40); assert.equal(a.out.filter((o) => o[2]).length, 0);
  const b = run(); b.say(20); b.hush(5); b.say(6); b.s.taken(); b.say(14); b.hush(40);
  assert.deepEqual(b.out.filter((o) => o[2]), [["w20", false, true]]);
});

test("a noise without words says only that it is over", () => {
  const out = [], s = new Spoken({ decode: () => "", result: (t, f) => out.push([t, !!f.final]) });
  for (let i = 0; i < 9; i++) s.feed(win(1), true); for (let i = 0; i < 40; i++) s.feed(win(0), false);
  assert.deepEqual(out.at(-1), ["", true]);
});

test("words said and over before the app took the ones before them are not lost", () => {
  const { s, out, say, hush } = run();
  say(20); hush(5); say(10); hush(3); s.taken(1);
  assert.deepEqual(out.at(-1), ["w10", true, false]);
  hush(40); assert.deepEqual(out.filter((o) => o[2]), [["w10", false, true]]);
});

test("a recogniser that answers later: the words come, the last ones before the microphone counts as closed", async () => {
  const out = [], waits = [], s = new Spoken({ decode: (a) => new Promise((r) => waits.push(() => r(`w${Math.round(a.length / 512)}`))), result: (t, f) => out.push([t, !!f.settled, !!f.final]) });
  const next = async () => { waits.shift()?.(); await new Promise((r) => setImmediate(r)); };
  for (let i = 0; i < 30; i++) s.feed(win(1), true);
  assert.equal(waits.length, 1); // one reading at a time
  s.feed(win(0), false); let over = false; const closed = s.close().then(() => { over = true; });
  await next(); assert.equal(over, false);
  while (waits.length) await next();
  await closed; assert.equal(out.at(-1)[2], true); assert.match(out.at(-1)[0], /^w3\d$/);
});

test("the app is told that the words up to a pause are being read, before they are", async () => {
  const order = []; let done; const s = new Spoken({ decode: () => new Promise((ok) => (done = ok)), result: (text, f) => f.settled && order.push(text), reads: () => order.push("reading"), clock: () => 0 });
  for (let i = 0; i < 20; i++) s.feed(win(1), true); s.feed(win(0), false); assert.deepEqual(order, ["reading"]);
  for (let i = 0; i < 4; i++) { done("open calculator"); await new Promise((ok) => setTimeout(ok)); }
  assert.deepEqual(order, ["reading", "open calculator"]);
});
