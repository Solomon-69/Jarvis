// What lost rounds teach the first judgement: a mix-up that comes back becomes a rule, short, and never the answer of one round.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.OPENSKYDIVE_LOG_DIR = mkdtempSync(join(tmpdir(), "rules-"));
const { causeIn, causes, keepCause, KNOWN, learned, RULES_USED, rulesText, WEIGH } = await import("../src/agent/geoguessr/rules.js");
const { placePrompt } = await import("../src/agent/geoguessr/place.js");
const { beginNotes, endNotes, lookBack } = await import("../src/agent/geoguessr/notes.js");
const { Talker } = await import("../src/channel/claude-talker.js");

test("the rules stand between the clues and the form of the answer, and only when they are used", () => {
  const p = placePrompt(rulesText([]));
  assert.equal(placePrompt().includes(WEIGH), RULES_USED);
  assert.match(placePrompt(""), /two candidate regions\. A name you can read decides/);
  assert.ok(p.indexOf(WEIGH) > p.indexOf("two candidate regions") && p.indexOf(WEIGH) < p.indexOf("Answer in exactly this form"));
  assert.ok(KNOWN.every((k) => p.includes(k)));
});

test("no rule names coordinates, and all of them stay short", () => {
  assert.doesNotMatch(rulesText([]), /-?\d{1,3}\.\d/);
  assert.ok(KNOWN.every((k) => k.length < 420), "each rule");
  assert.ok(rulesText([]).split(" ").length < 420, "all of them");
});

test("the cause is taken out of the look back, the lesson stays as it was said", () => {
  const r = causeIn("I took it for Georgia. It was Uzbekistan.\nCAUSE mixed | TOOK eastern Georgia | WAS eastern Uzbekistan | CLUE lined ditches and high walls");
  assert.deepEqual(r, { lesson: "I took it for Georgia. It was Uzbekistan.", cause: { why: "mixed", took: "eastern Georgia", was: "eastern Uzbekistan", clue: "lined ditches and high walls" } });
  assert.match(causeIn(`x\nCAUSE mixed | TOOK a | WAS b | CLUE ${"longer words ".repeat(20)}`).cause.clue, /(?:longer|words)$/, "cut between two words");
  assert.deepEqual(causeIn("Only words."), { lesson: "Only words.", cause: null });
  assert.equal(causeIn("x\nCAUSE nothing | TOOK none | WAS 40.91, 72.91 | CLUE none").cause.was, null, "never the numbers of a place");
  assert.doesNotMatch(causeIn("x\nCAUSE mixed | TOOK <b>{geo}</b> | WAS y | CLUE `z`").cause.took, /[<>{}`]/);
});

test("the same two regions a second time are a rule, once is not", () => {
  const one = { id: "1", why: "mixed", took: "Goiás", was: "Bahia", clue: "phone codes" }, two = { id: "2", why: "mixed", took: "bahia", was: "goiás", clue: null };
  assert.deepEqual(learned([one]), []);
  assert.deepEqual(learned([one, two]), ["Goiás and Bahia, mixed up 2 times: phone codes."]);
  const many = Array.from({ length: 40 }, (_, i) => ({ id: String(i), why: "mixed", took: `A${i % 20}`, was: "B".repeat(100), clue: "c".repeat(100) }));
  assert.equal(learned(many).length, 5);
  assert.ok(learned(many).every((r) => r.length <= 201));
});

test("a lost round leaves its cause behind, and the same round never counts twice", async () => {
  const x = {}, note = beginNotes(x, { map: "world" }, 1000);
  endNotes(x, { pin: [1, 1], points: "4,000", distance: "400 km", truth: [2, 2] }, 2000);
  const said = await lookBack({ ask: async () => "I took it for Goiás.\nCAUSE mixed | TOOK Goiás | WAS Bahia | CLUE phone codes" }, note, []);
  assert.equal(said, "I took it for Goiás.");
  assert.equal(note.lesson, "I took it for Goiás.");
  assert.equal(note.cause.was, "Bahia");
  keepCause(note.id, note.cause);
  assert.equal(causes().length, 1);
  keepCause("other", { why: "mixed", took: "Goiás", was: "Bahia", clue: "phone codes" });
  assert.match(placePrompt(rulesText()), /Goiás and Bahia, mixed up 2 times: phone codes\./);
});

test("a session started anew asks for its prompt again", () => {
  const seen = []; let n = 0;
  const t = new Talker({ bin: () => "claude", env: () => ({}), dir: tmpdir(), prompt: () => `rules ${++n}`, run: (_, args) => { seen.push(args[args.indexOf("--system-prompt") + 1]); return { once() {}, stdin: { on() {} }, stdout: { setEncoding() { return this; }, on() {} }, kill() {} }; } });
  t.warm(); t.stop(); t.warm(); t.stop();
  assert.deepEqual(seen, ["rules 1", "rules 2"]);
});
