// Two Macs side by side in one step: every line of a new page says how much longer it took than on the M3, and which part is to blame.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reportText } from "../src/telemetry/check-mac.js";
import { beside, blame, comparison, lightWays, readPage, talkerIdle } from "../src/telemetry/compare-mac.js";

const M3 = readFileSync(new URL("../src/telemetry/yardstick-m3.txt", import.meta.url), "utf8"), GB = 1024 ** 3, than = readPage(M3);
const memory = { all: 8 * GB, free: GB, swap: 3 * GB, pressure: "high", jarvis: GB / 2 };
/** A page of a Mac whose parts took so many times as long as on the M3. */
const page = ({ ai = 1, here = 1, app = 1, screen = 1, model = than.ai, broken = null } = {}) => ({ at: "2026-12-30 10:00", version: "2.2", mac: "Mac14,2", macos: "27.3", cores: 8, ai: model, effort: than.effort, before: memory, after: memory, load: [1, 1, 1],
  internet: than.internet, hearing: { sound: 4850, first: 90, again: than.hearing * screen }, screen: { text: than.text * screen, picture: than.picture * screen, click: than.click * screen }, drawing: { fps: 60, worst: 17 }, light: lightWays({ memory: 8 * GB, most: 5 }),
  requests: Object.entries(than.requests).map(([words, q]) => { const p = { waiting: q.waiting * ai, here: q.here * here, app: q.app * app }; return { words, ...p, all: p.waiting + p.here + p.app, ok: words !== broken, who: null }; }) });

test("the saved page of the M3 is read in full, and has nothing private in it", () => {
  assert.equal(Object.keys(than.requests).length, 10); assert.deepEqual(than.requests["Open Calculator"], { all: 790, waiting: 80, here: 640, app: 80, ok: true });
  assert.deepEqual([than.ai, than.effort, than.hearing, than.text, than.picture, than.click, than.fps], ["Claude Sonnet 5.6", "medium", 80, 10, 90, 30, 60]); assert.deepEqual(Object.keys(than.internet), ["Anthropic", "OpenAI", "Apple"]);
  assert.doesNotMatch(M3, /@|\/Users\/|yael|solomon/i);
});

test("small differences are none; a larger one is told in plain words", () => {
  assert.equal(beside(90, 80), "as fast"); assert.equal(beside(1080, 1000, 50), "as fast"); assert.equal(beside(400, 1000), "faster"); assert.equal(beside(NaN, 5), ""); assert.equal(beside(5, undefined), "");
  assert.equal(beside(840, 400), "2.1 times as long, 0.44 s more");
  assert.equal(blame({ waiting: 100, here: 900, app: 50 }, { waiting: 90, here: 300, app: 50 }), "this Mac"); assert.equal(blame({ waiting: 1 }, { waiting: 5 }), null);
});

test("a slow Mac, a slow AI and a slow app are each blamed for what is theirs, line by line and at the top", () => {
  const mac = reportText(page({ here: 5, screen: 6 }));
  assert.match(mac, /Compared with the M3 \(Mac15,12, 8 cores\): slower\. .* times as long\.\nMost of it comes from this Mac: this Mac \S+ s more\./); assert.match(mac, /Open Calculator .*\[M3: 4\.\d times as long, 2\.\d\d s more, because of this Mac\]/);
  assert.match(mac, /capital of Australia.*\[M3: as fast\]/); assert.match(mac, /Picture of the screen\s+0\.54 s   \[M3: 6\.0 times as long, 0\.45 s more\]/); assert.match(mac, /Internet, Apple .*\[M3: as fast\]/);
  assert.match(reportText(page({ ai: 3 })), /Most of it comes from the AI/); assert.match(reportText(page({ ai: 3 })), /capital of Australia.*because of the AI\]/); assert.match(reportText(page({ app: 20 })), /Most of it comes from the app or web page/);
});

test("the same speed is said as such; another AI and a request that failed are named and not mixed in", () => {
  assert.match(reportText(page()), /Compared with the M3 .*: as fast\./); assert.doesNotMatch(reportText(page()), /times as long|Another AI/);
  const other = reportText(page({ ai: 4, model: "gpt-6.1-terra", broken: "Open Calculator" }));
  assert.match(other, /Another AI: gpt-6\.1-terra, effort medium, here; Claude Sonnet 5\.6/); assert.match(other, /The same 9 requests/); assert.match(other, /1 of the requests did not work here/); assert.match(other, /Open Calculator .*NOT DONE$/m);
  assert.deepEqual(comparison(page(), null).words, []);
});

test("a page with the comparison in it can be a yardstick itself", () => {
  const again = readPage(reportText(page({ here: 2 }))); assert.equal(Object.keys(again.requests).length, 10); assert.equal(again.picture, 90); assert.equal(again.requests["Open Calculator"].here, 1280);
});

test("8 GB: the lighter ways that switch on by themselves are named", () => {
  assert.equal(talkerIdle(8 * GB), 60_000); assert.equal(talkerIdle(16 * GB), 300_000);
  assert.match(reportText(page()), /Lighter ways on this Mac\n  Apps left open: at most 5, fewer because of the memory.*\n.*ends after 1 min.*\n.*not by itself/); assert.doesNotMatch(lightWays({ memory: 16 * GB, most: 8 }).join(), /because of the memory/);
});
