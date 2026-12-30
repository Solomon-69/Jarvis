// Several pointers at once (29 Dec 2026): each part its own place and colour, and the apps of the parts beside each other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Hands } from "../src/hands.js";
import { Stage } from "../src/agent/stage.js";
import { byPlace, MAX_TOGETHER, togetherPlans } from "../src/agent/together.js";

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("each part keeps its own pointer, Jarvis's own stays the first, and a freed colour is used again", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "slots-"));
  try {
    writeFileSync(join(dir, "main.swift"), `var s = PointerSlots()
print(s.place(for: "channel:claude"), s.place(for: "channel:claude#notes"), s.place(for: "channel:claude#pages"), s.place(for: "channel:claude#notes"))
s.free(1); print(s.place(for: "planner:a#2"), s.place(for: "channel:claude#pages"))
for i in 0..<3 { _ = s.place(for: "x#\\(i)") }
print(Set(s.taken.values).count, (1...PointerSlots.extra).contains(s.place(for: "one#more"))); s.freeAll(); print(s.place(for: "z#z"))`);
    execFileSync("xcrun", ["swiftc", join(dir, "main.swift"), at("../app/Sources/OpenSkydive/PointerSlots.swift"), "-o", join(dir, "t")], { stdio: "pipe" });
    assert.deepEqual(execFileSync(join(dir, "t")).toString().trim().split("\n"), ["0 1 2 1", "1 2", "5 true", "1"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.match(readFileSync(at("../app/Sources/OpenSkydive/PointerSlots.swift"), "utf8"), new RegExp(`extra = ${MAX_TOGETHER} `));
});

test("the colours of the parts differ from each other and from Jarvis's own three", () => {
  const s = readFileSync(at("../app/Sources/OpenSkydive/BrandPalette.swift"), "utf8"), skies = [...s.matchAll(/Mark\(tip: 0x\w+, sky: 0x(\w{6})/g)].map((m) => m[1]);
  const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
  assert.equal(skies.length, 3 + MAX_TOGETHER); // blue, Claude's orange, Codex's black
  for (const [i, a] of skies.entries()) for (const b of skies.slice(i + 1)) assert.ok(far(a, b) > 80, `${a} and ${b}: ${far(a, b)}`);
});

function made(hands = new Hands()) {
  const log = [], stage = new Stage({}, { on: true, hands, raise: async (a) => { log.push(`up ${a}`); return true; } });
  stage.clear = async (apps) => { log.push(`clear ${apps}`); }; stage.tidy = { pair: async (...apps) => { log.push(`pair ${apps}`); return {}; } };
  return { stage, log, hands };
}

test("the apps of the parts stand beside each other, once; windows stay put when a step names a place by numbers", async () => {
  const { stage, log } = made();
  await stage.together(["Notes", "Pages"]); await stage.together(["Pages", "Notes"]);
  assert.deepEqual(log, ["clear Notes,Pages", "up Notes", "up Pages", "pair Notes,Pages"]);
  const two = made(); await two.stage.together(["Notes", "Pages"], { fixed: true });
  assert.deepEqual(two.log, ["clear Notes,Pages", "up Notes", "up Pages"]);
});

test("out of sight nothing comes up, and all the apps are known afterwards", async () => {
  const { stage, log, hands } = made(), worked = [];
  hands.unseen = { worked: (p) => worked.push(p.app) };
  await stage.together(["Notes", "Pages"]);
  assert.deepEqual(log, []); assert.deepEqual(worked, ["Notes", "Pages"]);
});

test("which plans name a place by numbers", () => {
  const plans = (steps) => togetherPlans({ plans: [{ cursor: "a", app: "Notes", steps }] }).plans;
  assert.equal(byPlace(plans([{ click: [10, 20] }])), true); assert.equal(byPlace(plans([{ drag: { from: [1.5, 2], to: [3, 4] } }])), true);
  assert.equal(byPlace(plans([{ click: 12 }, { type: "a, b" }, { key: "cmd+n" }])), false);
});
