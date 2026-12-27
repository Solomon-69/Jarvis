import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";

/** An app whose page in front changes: `fronts` says, look by look, whether that page has words on it already. */
function app(fronts) {
  const log = [];
  let look = 0;
  return { log, async menu(a, path) { log.push(["menu", String(path)]); }, async key(a, k) { log.push(["key", k]); }, async type(a, t) { log.push(["type", t]); },
    async probe() { const f = fronts(look++, log); return f === null ? {} : { role: "AXTextArea", empty: !f, bundle_id: "com.apple.TextEdit" }; }, async ax() { return "0 window"; }, async hash() { return "h"; }, lastSize() { return { width: 9, height: 9 }; } };
}
const typed = (x) => x.log.filter(([w]) => w === "type").length, news = (x) => x.log.filter(([w]) => w !== "type").length;

test("the words wait until the new page is in front", async () => {
  const x = app((look) => look < 3), e = new Engine(x);
  await e.act("TextEdit", { key: "cmd+n" }); await e.act("TextEdit", { type: "Edinburgh with Mum" });
  assert.equal(typed(x), 1); assert.equal(news(x), 1);
});
test("an old page that comes in front: a new one is asked for once more", async () => {
  const x = app((look, log) => log.length < 2), e = new Engine(x);
  await e.act("TextEdit", { key: "cmd+n" }); await e.act("TextEdit", { type: "Edinburgh with Mum" });
  assert.equal(news(x), 2); assert.equal(typed(x), 1);
});
test("when it stays an old page, nothing is typed", async () => {
  const x = app(() => true), e = new Engine(x);
  await e.act("TextEdit", { key: "cmd+n" });
  await assert.rejects(() => e.act("TextEdit", { type: "Edinburgh with Mum" }), /already has words on it/);
  assert.equal(typed(x), 0);
});
test("only the first words after a new page are held up, and only in that app", async () => {
  const x = app((look) => look > 0), e = new Engine(x);
  await e.act("TextEdit", { key: "cmd+n" }); await e.act("TextEdit", { type: "one" }); await e.act("TextEdit", { type: " two" });
  assert.equal(typed(x), 2);
  const y = app(() => true), f = new Engine(y);
  await f.act("TextEdit", { key: "cmd+n" }); await f.act("Mail", { type: "hello" }); await f.act("TextEdit", { type: "more" });
  assert.equal(typed(y), 2);
});
test("a field that does not say whether it is empty is no reason to wait", async () => {
  const x = app(() => null), e = new Engine(x), from = Date.now();
  await e.act("Safari", { key: "cmd+n" }); await e.act("Safari", { type: "bbc.com" });
  assert.equal(typed(x), 1); assert.ok(Date.now() - from < 900);
});
