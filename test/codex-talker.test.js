import { test } from "node:test";
import assert from "node:assert/strict";
import { CodexTalker, Talkers } from "../src/channel/codex-talker.js";
import { lastPicture, noteForTalk, record } from "../src/agent/aside.js";

/** A Codex process that opens a thread at once and answers each turn with `answer`. */
function codex(answer = "I think it is Peru.") {
  const c = { child: {}, thread: "work", uses: { model: "m", tier: null }, sent: [] };
  c.send = (child, method, params, then) => {
    c.sent.push({ method, params });
    if (method === "thread/start") return then({ thread: { id: "talk" } });
    then({});
    setImmediate(() => {
      c.talker.event({ method: "item/completed", params: { threadId: "talk", item: { type: "agentMessage", text: answer } } });
      c.talker.event({ method: "turn/completed", params: { threadId: "talk", turn: {} } });
    });
  };
  return c;
}

test("with ChatGPT a second thread without tools talks, with the picture and the thought", async () => {
  const c = codex(), t = new CodexTalker({ codex: c });
  assert.equal(await t.ask("Where are we?", "rec", { data: "AA", mimeType: "image/png" }), "I think it is Peru.");
  assert.deepEqual(c.sent[0].params.dynamicTools, []);
  assert.equal(c.sent[1].params.input[0].type, "image");
  await t.ask("And now?", "rec");
  assert.equal(c.sent.filter((s) => s.method === "thread/start").length, 1, "one thread for all questions");
  assert.equal(t.event({ method: "turn/completed", params: { threadId: "work" } }), false, "the thread that works keeps its events");
});

test("the one that talks is that of the brain at work", async () => {
  const c = codex("chatgpt"), claude = { ask: async () => "claude", warm() {}, stop() {} }, both = new Talkers(claude, new CodexTalker({ codex: c }));
  assert.equal(await both.ask("x", "r"), "chatgpt");
  c.child = null;
  assert.equal(await both.ask("x", "r"), "claude");
});

test("a call leaves its thought and its picture for the talk; an old picture is not shown", () => {
  const run = { instruction: "play" };
  noteForTalk(run, { why: "red soil, so Brazil; next the map" }, { content: [{ type: "image", data: "AA", mimeType: "image/jpeg" }] }, 1000);
  assert.match(record(run, { now: 4000 }), /thought 3 s ago: red soil, so Brazil/);
  assert.equal(lastPicture(run, 4000).mimeType, "image/jpeg");
  assert.equal(lastPicture(run, 200_000), undefined);
});
