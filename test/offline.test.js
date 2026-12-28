// The internet is off (src/agent/offline.js).
import test from "node:test";
import assert from "node:assert/strict";
import { linked, Offline } from "../src/agent/offline.js";

const net = (address, family = "IPv4", internal = false) => [{ address, family, internal }];
test("a VPN tunnel, AirDrop or a card without an address is no network", () => {
  assert.equal(linked({ lo0: net("127.0.0.1", "IPv4", true), utun3: net("10.0.0.2"), awdl0: net("fe80::1", "IPv6"), en0: net("169.254.3.4") }), false);
  assert.equal(linked({ en0: net("192.168.1.4") }), true); assert.equal(linked({ en5: net("2a01:cb00::1", "IPv6") }), true); assert.equal(linked({}), false);
});

const made = ({ has = true, link = () => false, probe = async () => false } = {}) => {
  const timers = [], s = { on: false, has: () => has, start: async () => { s.on = true; }, end: () => { s.on = false; s.ended = true; } };
  const o = new Offline({ standIn: () => s, link, probe, wait: (f) => { timers.push(f); return {}; } }); s.start = () => { s.on = true; return Promise.resolve(); };
  return { o, s, timers, runs: {} };
};

test("the free model takes over at once and stops when the internet is back", async () => {
  let up = false; const { o, s, timers, runs } = made({ link: () => up, probe: async () => up });
  assert.equal(o.now(), true); assert.equal(o.take(runs), true); assert.ok(runs.ready); assert.equal(s.on, true);
  await timers.at(-1)(); assert.equal(o.on, true); up = true; await timers.at(-1)(); assert.equal(o.on, false); assert.equal(s.ended, true); assert.equal(o.now(), false);
});

test("a stand-in for a used-up plan is not ended by the internet", async () => {
  let up = false; const { o, s, timers, runs } = made({ link: () => up, probe: async () => up }); s.on = true;
  o.now(); assert.equal(o.take(runs), true); up = true; await timers.at(-1)(); assert.equal(s.ended, undefined);
});

test("a request that nobody answers ends with plain words, only when the internet really is silent", async () => {
  const ends = [], run = (over = {}) => ({ stats: { tool_calls: 0 }, finish: (ok, text) => ends.push([ok, text]), ...over });
  const good = made({ link: () => true, probe: async () => true }); good.o.watch(run(), good.runs); await good.timers.at(-1)(); assert.equal(ends.length, 0);
  const busy = made({ link: () => true }); busy.o.watch(run({ stats: { tool_calls: 2 } }), busy.runs); await busy.timers.at(-1)(); assert.equal(ends.length, 0);
  const talking = made({ link: () => true }); talking.o.watch(run(), { ...talking.runs, channel: { attached: () => ({ net: () => 1500 }) } }); await talking.timers.at(-1)(); assert.equal(ends.length, 0); // Claude's answer is coming in
  const off = made({ link: () => true, has: false }); off.o.watch(run(), off.runs); await off.timers[0](); assert.equal(ends[0][0], false); assert.match(ends[0][1], /^The internet does not answer\. I can still do/); assert.equal(off.o.on, true);
});
