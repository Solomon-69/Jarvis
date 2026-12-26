// "Every time I go on this website, first go to this section": kept, applied, listed and forgotten by Jarvis itself, whichever agent is connected.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { AGENT_FILES, tellAgents } from "../src/agent/agent-memory.js";
import { instantPlan } from "../src/agent/instant.js";
import { ruledPlan, rulesFor, RuleWatch } from "../src/agent/kept-rules.js";
import { keepWords, placeRule } from "../src/agent/kept-words.js";
import { pickRule, pressName } from "../src/agent/native-tools/first-rule.js";
import { remembered, runRemember } from "../src/agent/native-tools/remember.js";

const own = () => { const dir = mkdtempSync(join(tmpdir(), "kept-")); process.env.OPENSKYDIVE_REMEMBER_FILE = join(dir, "r.json"); return () => { delete process.env.OPENSKYDIVE_REMEMBER_FILE; rmSync(dir, { recursive: true, force: true }); }; };

test("the ways people say a rule", () => {
  for (const [said, key, act] of [
    ["Every time I go on Wikipedia, first go to the Contents page", "wikipedia", "go to the Contents page"],
    ["whenever I open Notes make a new note first", "notes", "make a new note"],
    ["From now on, when I go to BBC News always go to the sport section first", "bbc news", "go to the sport section"],
    ["Remember that every time I visit github.com you should open the pull requests tab", "github", "open the pull requests tab"],
    ["Always go to subscriptions first when I open YouTube", "youtube", "go to subscriptions"],
  ]) { assert.ok(keepWords(said)?.add, said); const r = placeRule(said); assert.deepEqual([r.key, r.act], [key, act]); }
});
test("tasks, reminders and questions are not taken for things to remember", () => {
  for (const said of ["open Wikipedia", "remember to buy milk", "remember to call mum at 5", "never mind", "When I open Safari, go to the reading list", "do you remember the name of that film?", "always on top please and now open Notes right now"]) assert.equal(keepWords(said), null, said);
});
test("a rule goes for every request that goes to its place, and for no other", () => {
  const lines = ["Every time I go on Wikipedia, first go to the Contents page"], ask = (said, seen = new Map(), now = 1e9) => rulesFor(said, { lines, seen, now }).length;
  for (const said of ["open Wikipedia", "go on wikipedia", "go to wikipedia.org and look up cats", "look up cats on Wikipedia", "search Wikipedia for Mars", "Can you open the Wikipedia website please"]) assert.equal(ask(said), 1, said);
  for (const said of ["open Notes", "what is a wiki", "write an email about Wikipedia", "forget the Wikipedia rule"]) assert.equal(ask(said), 0, said);
  const seen = new Map();
  assert.equal(ask("open Wikipedia", seen), 1);
  assert.equal(ask("now search for cats on Wikipedia", seen, 1e9 + 60_000), 0, "the same visit goes on");
  assert.equal(ask("open Wikipedia", seen, 1e9 + 120_000), 1, "told to go there again");
});
test("Jarvis does a plain press itself, right after opening", () => {
  const rule = placeRule("Every time I go on Wikipedia, first go to the Contents page"), plan = ruledPlan(instantPlan("open wikipedia", { find: () => null }), [rule]);
  assert.deepEqual(plan.rounds.map((r) => r[0].name), ["open_app", "first_rule"]);
  assert.deepEqual(plan.rounds[1][0].args, { act: "go to the Contents page", place: "Wikipedia", kept: true, site: true });
  assert.equal(ruledPlan(null, [rule]), null, "the agent does it, with the rule");
  assert.equal(pressName("go to the Contents page"), "Contents");
  assert.equal(pressName("search for cats and open the first"), null);
  assert.equal(pickRule("1 link Main page\n2 link Contents\n3 link Contents", "contents").index, 2);
  assert.equal(pickRule("1 link Download page\n2 link Downloads", "download").index, 2, "the start of the word, heard early");
});
test("an agent's answer waits until the rule was done, also in a place it went to by itself", () => {
  const rule = placeRule("Every time I go on Wikipedia, first go to the Contents page"), w = new RuleWatch([rule], []);
  assert.match(w.missing(), /not followed/);
  w.saw("act", { app: "Safari", steps: [{ click: "Contents" }] });
  assert.equal(w.missing(), null);
  const alone = new RuleWatch([], ["Every time I go on Wikipedia, first go to the Contents page"]);
  assert.equal(alone.saw("open_app", { app: "Safari", url: "https://apple.com" }), "");
  assert.match(alone.saw("open_app", { app: "Safari", url: "https://en.wikipedia.org/wiki/Cat" }), /very first thing is: go to the Contents page/);
  assert.ok(alone.missing());
});
test("kept, replaced for the same place, listed and forgotten", async () => {
  const done = own();
  try {
    assert.match((await runRemember({ said: "Every time I go on Wikipedia, first go to Contents" })).text, /^ok: I'll remember: every time on Wikipedia, first go to Contents/);
    await runRemember({ said: "Every time I open Wikipedia first go to Current events" });
    assert.deepEqual(remembered(), ["Every time I open Wikipedia first go to Current events"]);
    await runRemember({ said: "Remember that I live in Paris" });
    assert.match((await runRemember({ said: "What do you remember?" })).text, /Current events; I live in Paris/);
    assert.match((await runRemember({ said: "Forget the Wikipedia rule" })).text, /^ok: Forgotten/);
    assert.deepEqual(remembered(), ["I live in Paris"]);
    assert.match((await runRemember({ said: "Remember that my password is hunter2 for the bank" })).text, /don't keep passwords/);
    assert.deepEqual(remembered(), ["I live in Paris"]);
  } finally { done(); }
});
test("the agents' own memory files: written, changed and cleaned, the rest untouched", () => {
  const home = mkdtempSync(join(tmpdir(), "agents-"));
  try {
    mkdirSync(join(home, ".claude")); mkdirSync(join(home, ".codex")); writeFileSync(join(home, ".codex", "AGENTS.md"), "# Mine\nkeep this\n");
    assert.deepEqual(tellAgents(["One", "Two"], { home }), ["Claude", "ChatGPT (Codex)"]);
    const [claude, codex] = AGENT_FILES(home).map((a) => a.file);
    assert.match(readFileSync(claude, "utf8"), /- One\n- Two/);
    tellAgents(["Three"], { home });
    assert.match(readFileSync(codex, "utf8"), /^# Mine\nkeep this\n\n<!-- Jarvis/); assert.doesNotMatch(readFileSync(codex, "utf8"), /One/);
    tellAgents([], { home });
    assert.equal(readFileSync(codex, "utf8"), "# Mine\nkeep this\n"); assert.throws(() => readFileSync(claude));
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("a site known by its name has its rule, spoken and typed", async () => {
  const { openPlan } = await import("../src/agent/instant.js"), { ruledPlan, ruleCall } = await import("../src/agent/kept-rules.js");
  const lines = ["Every time I go on Hacker News, first go to the ask page", "Every time I go on Wikipedia, first go to the Contents page"];
  assert.equal(ruleCall("Open Hacker News", [{ name: "web_go", args: { url: "https://news.ycombinator.com/" } }], lines).args.act, "go to the ask page");
  for (const [said, url] of [["Open Hacker News", "https://news.ycombinator.com/"], ["Go to the Wikipedia website please", "https://en.wikipedia.org/wiki/Main_Page"], ["Go on Wikipedia", "https://en.wikipedia.org/wiki/Main_Page"]]) {
    const plan = ruledPlan(openPlan(said, {}), rulesFor(said, { lines }));
    assert.equal(plan.rounds[0][0].args.url, url); assert.equal(plan.rounds[1][0].name, "first_rule");
  }
  assert.equal(openPlan("Open Notes and write a poem", {})?.rounds[0][0].args.app === "browser", false);
});

test("a link folded away in the site's own menu: the menu's button is found", async () => {
  const { pickMenu } = await import("../src/agent/native-tools/first-rule.js");
  assert.equal(pickMenu("11 container Help: Main menu\n12 pop up button Main menu\n13 link Menu of the day").index, 12);
  assert.equal(pickMenu("1 link Menu\n2 button Go back"), null);
});

test("where a rule led to is gone to straight away the next time, and forgotten after two weeks", async () => {
  const { mkdtempSync } = await import("node:fs"), { tmpdir } = await import("node:os"), { join } = await import("node:path");
  process.env.OPENSKYDIVE_RULE_PLACES = join(mkdtempSync(join(tmpdir(), "jt-")), "p.json");
  const { learnPlace, placeOfRule } = await import("../src/agent/rule-places.js"), { openPlan } = await import("../src/agent/instant.js");
  const lines = ["Every time I go on Wikipedia, first go to the Contents page"], [rule] = rulesFor("Open Wikipedia", { lines }), to = "https://en.wikipedia.org/wiki/Wikipedia:Contents";
  learnPlace(rule.place, rule.act, to);
  const plan = ruledPlan(openPlan("Open Wikipedia", {}), [rule]);
  assert.equal(plan.rounds.length, 1); assert.equal(plan.rounds[0][0].args.url, to);
  assert.equal(placeOfRule(rule.place, rule.act, Date.now() + 15 * 86_400_000), null);
  learnPlace(rule.place, rule.act, null); assert.equal(placeOfRule(rule.place, rule.act), null);
  delete process.env.OPENSKYDIVE_RULE_PLACES;
});
