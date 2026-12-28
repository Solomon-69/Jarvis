// How many apps stay open (src/agent/app-limit.js).
import test from "node:test";
import assert from "node:assert/strict";
import { AppLimit, limitFor } from "../src/agent/app-limit.js";

const GB = 1024 ** 3;
test("the number fits the Mac, and only the largest cut counts", () => {
  assert.deepEqual([8, 16, 24, 64].map((g) => limitFor({ memory: g * GB })), [5, 8, 12, 12]);
  assert.equal(limitFor({ memory: 16 * GB, pressure: 2, heat: 2, battery: 10, saving: true }), 6);
  assert.equal(limitFor({ memory: 16 * GB, pressure: 4 }), 4);
  assert.equal(limitFor({ memory: 8 * GB, pressure: 4, battery: 5 }), 3);
  assert.equal(limitFor({ memory: 16 * GB, battery: null }), 8);
  assert.deepEqual([limitFor({ memory: 16 * GB, screens: 2 }), limitFor({ memory: 24 * GB, screens: 3, strong: true }), limitFor({ memory: 8 * GB, screens: 2 })], [10, 18, 5]);
});

function mac(names, { most = 3, may = () => true, touched = () => false } = {}) {
  let t = 1e6; const did = [], open = names.map((n) => ({ name: n, id: n.toLowerCase(), hidden: false, front: false }));
  const op = async (o, a) => { if (o === "apps") return { apps: open.map((x) => ({ ...x })) }; const x = open.find((y) => y.id === a.app); did.push(`${o}:${a.app}`); if (o === "hide_app") x.hidden = true; if (o === "may_close") return { ok: true, yes: may(a.app) }; if (o === "quit") { open.splice(open.indexOf(x), 1); return { state: "quit" }; } return {}; };
  return { did, open, pass: (ms) => { t += ms; }, limit: new AppLimit({ op, setting: () => most, touched, now: () => t }) };
}

test("only what Jarvis opened, nobody touched and nobody used for long is hidden, then closed", async () => {
  const m = mac(["Theirs", "Mine1", "Mine2", "Mine3"], { touched: (a) => a === "Mine3" });
  for (const a of ["Mine1", "Mine2", "Mine3"]) { m.limit.ours(a); m.limit.used(a); m.pass(1000); }
  await m.limit.keep(["Mine2"]); assert.deepEqual(m.did, []);
  m.pass(61_000); await m.limit.keep(["Mine2"]); assert.deepEqual(m.did, ["hide_app:mine1"]);
  m.pass(31 * 60_000); await m.limit.keep(["Mine2"]); assert.deepEqual(m.did.slice(1), ["may_close:mine1", "quit:mine1"]);
  assert.deepEqual(m.open.map((a) => a.name), ["Theirs", "Mine2", "Mine3"]);
});

test("nothing unsaved or playing is closed, and below the limit nothing is", async () => {
  const m = mac(["A", "B", "C", "D"], { may: () => false }); m.limit.ours("A"); m.pass(40 * 60_000); await m.limit.keep(["B"]); assert.ok(m.open.some((a) => a.name === "A"));
  const few = mac(["A", "B"]); few.limit.ours("A"); few.pass(40 * 60_000); await few.limit.keep(["B"]); assert.equal(few.open.length, 2);
});
