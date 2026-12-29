// The fixed rules look at what is under every press, also in the middle of a quick row (follow): the same refusals as for a single click.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NativeExecutor } from "../src/executor/native.js";
import { guardInputs } from "../src/executor/guard.js";
import { fastStep } from "../src/fast/steps.js";
import { withRules, rulesOf } from "../src/rules/index.js";

const mac = process.platform === "darwin";
const hasSwift = () => { try { execFileSync("xcrun", ["swiftc", "--version"], { stdio: "ignore" }); return true; } catch { return false; } };
const target = { role: "AXGroup", labels: [], front: true };

/** A guarded executor: the first press reaches a harmless target, the second one `under`. */
function mail(under, { full = false } = {}) {
  const sent = []; let probes = 0;
  const client = { connected: true, close() {}, async call(op, args) {
    if (op === "probe") return ++probes === 1 ? target : { bundle_id: "com.apple.mail", window: "New Message", ...under };
    if (["click", "type", "key"].includes(op)) { if (op === "click" && args.known && full) return { full: true }; sent.push(op); }
    return op === "like_next" ? { at: [300, 200] } : op === "window" ? { x: 0, y: 33, width: 1470, height: 822, windowId: 7 } : {};
  } };
  const x = guardInputs(new NativeExecutor({}, () => {}, { client, verify: null, canvasClick: null, cdp: null, taps: true, names: { resolve: async (a) => a } }), { resolve: null });
  x.sizes.set("Mail", { width: 1280, height: 716 }); x.windows.set("Mail", { id: 7, x: 0, y: 33, width: 1470, height: 822 });
  return { x, sent, probes: () => probes };
}
const follow = (x, words = "press the two targets") => withRules(rulesOf([words]), () => fastStep({ x }, "Mail", { follow: [100, 200], times: 2 }, { target: async (t) => t, on: async () => {} }));

for (const [what, under, rule] of [
  ["sends", { role: "AXButton", labels: ["Send"] }, "send"], ["buys", { role: "AXButton", labels: ["Buy now"] }, "pay"],
  ["deletes for good", { role: "AXButton", labels: ["Delete Forever"] }, "destroy"],
  ["deletes, with a box that says it cannot be undone", { role: "AXButton", labels: ["Delete"], dialog: "Delete the message? This can't be undone." }, "destroy"],
]) test(`a quick press that ${what} is refused like any other, and nothing is pressed`, { skip: !mac }, async () => {
  const quick = mail(under), single = mail(under); await single.x.probe("Mail", [1, 1]);
  await assert.rejects(() => follow(quick.x), (e) => e.code === "rule" && e.rule === rule);
  assert.deepEqual(quick.sent, ["click"], "only the harmless first press was sent"); assert.equal(quick.probes(), 2);
  await assert.rejects(() => withRules(rulesOf(["press the targets"]), () => single.x.click("Mail", [300, 200])), (e) => e.rule === rule); assert.deepEqual(single.sent, []);
});

test("every press of a row is looked at, also one that goes the full way because something of the app lies over it", { skip: !mac }, async () => {
  const ok = mail(target); await follow(ok.x); assert.deepEqual([ok.probes(), ok.sent], [2, ["click", "click"]]);
  const over = mail({ role: "AXButton", labels: ["Send"] }, { full: true }); await assert.rejects(() => follow(over.x), (e) => e.rule === "send"); assert.deepEqual(over.sent, ["click"]);
});

test("nothing is typed into a password field", { skip: !mac }, async () => {
  const { x, sent } = mail({ role: "AXTextField", subrole: "AXSecureTextField", labels: ["Password"] }); await x.probe("Mail");
  await assert.rejects(() => withRules(rulesOf(["type my password"]), () => x.type("Mail", "abc")), (e) => e.code === "rule" && e.rule === "password"); assert.deepEqual(sent, []);
});

test("the answers of one check, asked together, are those of asking one by one (native AnswerBook.swift)", { skip: !mac || !hasSwift() }, () => {
  const dir = mkdtempSync(join(tmpdir(), "book-"));
  try {
    const at = (p) => new URL(p, import.meta.url).pathname;
    execFileSync("xcrun", ["swiftc", "-swift-version", "5", "-parse-as-library", "-o", join(dir, "checks"), at("../native/Sources/OSDNativeSupport/AnswerBook.swift"), at("fixtures/answer-book-checks.swift")], { stdio: "pipe" });
    const out = execFileSync(join(dir, "checks"), { encoding: "utf8" });
    assert.doesNotMatch(out, /WRONG/, out); assert.equal(out.match(/^right/gm).length, 4);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
