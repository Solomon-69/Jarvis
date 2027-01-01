// What sixteen short spoken commands showed on 1 January 2027.
import test from "node:test";
import assert from "node:assert/strict";
import { planPart } from "../src/agent/live/plan.js";
import { parts } from "../src/agent/live/split.js";
import { inWords } from "../src/agent/native-tools/calendar.js";
import { runInFront } from "../src/agent/native-tools/in-front.js";
import { ClearStage } from "../src/agent/clear-stage.js";

test("a new tab and the page for it are one tab, with the browser named or not", () => {
  for (const [said, browser] of [["Open a new tab in Safari and go to BBC News.", "Safari"], ["Open a new tab and go to BBC News", undefined], ["Open a new Chrome tab and go to BBC News", "Google Chrome"]]) {
    const [tab, page] = parts(said).parts, first = planPart(tab.text, {}), then = planPart(page.text, first.at);
    assert.equal(first.calls[0].args.action, "new_tab"); assert.equal(first.calls[0].args.browser, browser);
    assert.equal(then.calls[0].name, "web_go"); assert.equal(then.calls[0].args.tab, "same");
  }
  assert.equal(planPart("go to BBC News", {}).calls[0].args.tab, "new");
});
test("the named browser comes to the front before the tab is made", async () => {
  const did = [], rt = { engine: { x: { key: async (...a) => did.push(a) } } };
  const r = await runInFront({ action: "new_tab", browser: "Safari" }, { rt, os: "darwin", show: async ({ app }) => { did.push(["show", app]); return { text: "ok: open" }; } });
  assert.deepEqual(did, [["show", "Safari"], ["Safari", "cmd+t"]]); assert.match(r.text, /^ok/);
  assert.match((await runInFront({ action: "new_tab", browser: "Safari" }, { rt, os: "darwin", show: async () => ({ text: "error: no" }) })).text, /^error/);
});
test("the calendar is answered with what is in it, not with a number", () => {
  const on = (day, h, m = 0) => new Date(2030, 4, day, h, m), a = on(6, 0), ev = (title, start, day = false) => ({ title, start, end: start, day, calendar: "Home" });
  assert.equal(inWords([ev("Dentist", on(6, 9, 30)), ev("Anna's birthday", on(6, 0), true)], a, a), "On Monday 6 May: Dentist at 09:30 and Anna's birthday.");
  assert.equal(inWords([ev("Dentist", on(6, 9, 30))], a, on(8, 0)), "From Monday 6 May to Wednesday 8 May: Dentist at 09:30 on Monday 6 May.");
  assert.match(inWords(Array.from({ length: 8 }, (_, i) => ev(`E${i}`, on(6, 8 + i))), a, a), /E4 at 12:00 and 3 more\.$/);
  const now = new Date(); assert.match(inWords([ev("Swim", now)], now, now), /^Today: Swim at /);
});
test("two apps asked for in one breath both stay; one asked for later does not keep the first", async () => {
  const seen = []; let t = 1e6;
  const s = new ClearStage({ op: async (_n, a) => { seen.push([...a.keep]); return { hidden: [], ms: 1 }; }, now: () => t, who: { apart: false, busy: false }, timers: { setInterval: () => ({}), clearInterval() {} } });
  await s.for("Notes", "Open notes"); t += 1000; await s.for("Calendar", "Open a calendar"); t += 1000; await s.for("Maps", "Open Maps");
  assert.deepEqual(seen, [["notes"], ["notes", "calendar"], ["notes", "calendar", "maps"]]);
  t += 20_000; await s.for("TextEdit", "Open TextEdit"); assert.deepEqual(seen.at(-1), ["textedit"]);
});
