import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { warm, LOCAL_PROMPT } from "../src/agent/local.js";
import { recentTasks, systemPrompt } from "../src/agent/settings.js";
import { CLOSING_NOTE } from "../src/agent/closing.js";

test("the warm-up reads exactly what every request starts with, and past tasks stay out of it", async () => {
  let body;
  const srv = createServer(async (q, r) => { const c = []; for await (const x of q) c.push(x); body = JSON.parse(Buffer.concat(c)); r.writeHead(200, { "content-type": "text/event-stream" }); r.end('data: {"choices":[{"delta":{"content":"k"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const p = { name: "on-this-mac", baseUrl: `http://127.0.0.1:${srv.address().port}/v1`, model: "m", stream: true };
  assert.equal(await warm(p, {}, () => {}, { skipClosing: true }), true);
  assert.ok(body.messages[0].content.startsWith(LOCAL_PROMPT + CLOSING_NOTE));
  assert.match(JSON.stringify(body.tools), /done_message/);
  srv.close();
  const past = [1, 2, 3, 4].map((n) => ({ instruction: `task ${n}`, ok: true, answer: `did ${n}` }));
  assert.equal(systemPrompt({}, [], "x", LOCAL_PROMPT), LOCAL_PROMPT);
  assert.match(recentTasks(past, "x", 3), /task 2[^]*task 4/);
  assert.doesNotMatch(recentTasks(past, "x", 3), /task 1/);
});
