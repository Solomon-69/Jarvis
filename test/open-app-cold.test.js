// #21: with Live video on, "打开计算器" on a Chinese Windows failed from a cold start. The planner named the app
// "Calculator" (or the Mac bundle id from the tool description), the Start menu only knows 计算器, and open_app
// still answered ok, so every later tool failed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { appParam, agentTools } from "../src/agent/tools.js";
import { notOpened } from "../src/agent/tools.js";

test("on Windows the app parameter names Start menu names, not Mac bundle ids", () => {
  assert.doesNotMatch(appParam("win32").description, /com\.apple/);
  assert.match(appParam("win32").description, /Start menu/);
  assert.match(appParam("darwin").description, /com\.apple\.calculator/);
  const open = agentTools("win32").find((t) => t.function.name === "open_app");
  assert.equal(open.function.parameters.properties.app.description, appParam("win32").description);
});

test("open_app reports an app the helper could not find instead of ok", () => {
  assert.match(notOpened("Calculator", new Error("native ax: not-found: no running app or program named Calculator")), /^error: Calculator did not open .*计算器/);
  assert.match(notOpened("calc.exe", new Error("native ax: not-found: calc.exe started but showed no window")), /^error: calc\.exe did not open/);
  assert.equal(notOpened("Calculator", new Error("native ax: timeout")), null, "other read errors keep the ok answer");
});
