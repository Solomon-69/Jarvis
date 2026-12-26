import { test } from "node:test";
import assert from "node:assert/strict";
import { RoomTalk } from "../src/agent/room-talk.js";

const at = (t = { now: 0 }) => ({ t, room: new RoomTalk({ now: () => t.now }) });

test("two sentences that were not for Jarvis end the listening, the name begins it again", () => {
  const { room } = at();
  room.overheard("the team was late again"); assert.equal(room.over, false); assert.equal(room.leavesOut("open Notes"), false);
  room.overheard("she said so yesterday"); assert.equal(room.over, true); assert.equal(room.leavesOut("find your keys"), true);
  room.called(); assert.equal(room.leavesOut("open Notes"), false);
});

test("after one, nothing is sent, deleted or bought without the name", () => {
  const { room } = at(); assert.equal(room.leavesOut("delete that note"), false);
  room.overheard("the team was late again");
  for (const w of ["delete that note", "send it to her", "buy the tickets"]) assert.equal(room.leavesOut(w), true, w);
});

test("a sentence taken without the name in which the agent finds no request counts as talk", () => {
  const { room } = at(); room.heldNothing(); assert.equal(room.some, false);
  room.taken(); room.heldNothing(); assert.equal(room.some, true);
});

test("a thank you or an um is not talk of others, and old talk is forgotten", () => {
  const { t, room } = at(); for (const w of ["thanks", "okay great", "um", "yes that's it", ""]) room.overheard(w); assert.equal(room.some, false);
  room.overheard("one"); room.overheard("two"); t.now = 21_000; assert.equal(room.over, false);
});

test("what was begun of talk that was not for Jarvis is taken back and its agent stopped", async () => {
  const { Live } = await import("../src/agent/live/live.js"); let stopped = 0;
  const live = new Live({ act: async () => ({ ok: true }), plan: () => null, agent: () => ({ stop: () => stopped++, steer() {} }) });
  live.heard("a", "find your keys before we leave", { first: false, quiet: true, final: true }); assert.equal(live.takes.get("a").agentRun !== undefined, true);
  live.unsaid("Find your keys before we leave."); assert.equal(stopped, 1); assert.equal(live.takes.size, 0);
});
