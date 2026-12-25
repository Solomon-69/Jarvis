import test from "node:test";
import assert from "node:assert/strict";
import { ChatBrain } from "../src/agent/chat.js";
import { standIn } from "../src/brains/routes.js";

const made = (installed) => {
  const used = [], stopped = [];
  const brains = { list: () => ({ models: [{ id: "big", installed: false }, { id: "small", installed }] }), entry: () => ({ name: "Small" }), engine: { url: "http://127.0.0.1:1/v1", stop: () => stopped.push(1) }, use: async (id) => { used.push(id); } };
  const rt = { cfg: { providers: [{ name: "other" }], agent: { claudeHidden: true } } }, runs = { warm: async () => {} };
  return { s: standIn(rt, runs, brains), used, stopped, rt };
};

test("the free model stands in for a used-up plan and gives its memory back afterwards; the person's choice is not changed", async () => {
  const { s, used, stopped, rt } = made(true);
  assert.equal(s.has(), true);
  await s.start(); await s.start();
  assert.deepEqual(used, ["small"]);
  assert.equal(rt.cfg.providers.length, 2);
  assert.deepEqual(rt.cfg.agent, { claudeHidden: true, provider: rt.cfg.providers[1].name });
  s.end(); s.end();
  assert.equal(stopped.length, 1);
});

test("with no free model downloaded nothing starts", async () => {
  const { s, used } = made(false);
  assert.equal(s.has(), false);
  await s.start();
  assert.deepEqual(used, []);
});

test("a model of this Mac is never sent a picture; another one is", () => {
  const b = new ChatBrain({ name: "on-this-mac", model: "m", baseUrl: "http://127.0.0.1:1/v1", brain: "small" });
  const messages = [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:x" } }, { type: "text", text: "hi" }] }, { role: "user", content: "plain" }];
  assert.deepEqual(b.bodyFor(b.cfg, { messages }).messages.map((m) => (Array.isArray(m.content) ? m.content.map((c) => c.type) : m.content)), [["text", "text"], "plain"]);
  assert.equal(b.bodyFor({ name: "cloud", model: "x" }, { messages }).messages, messages);
});
