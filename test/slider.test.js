import { test } from "node:test";
import assert from "node:assert/strict";
import { howFar, isSlider, setSlider } from "../src/fast/slider.js";

const DUMP = "3 window Dock\n\t9 button Close\n\t18 slider Dock Size, Value: 0.4\n\t19 text Large";

test("a slider is known by its line, and only that one", () => {
  assert.deepEqual([isSlider(18, DUMP), isSlider(9, DUMP), isSlider(8, DUMP), isSlider([3, 4], DUMP), isSlider(18)], [true, false, false, false, false]);
});

test("percent and plain numbers", () => {
  assert.deepEqual([howFar("70%"), howFar("0.8"), howFar("40 percent"), howFar("larger")], [{ percent: 70 }, { value: 0.8 }, { percent: 40 }, null]);
});

test("it says where the slider stands, and does not claim what did not move", async () => {
  const at = (there, now) => ({ op: async (name, a) => { assert.deepEqual([name, a], ["slider", { app: "System Settings", element: 18, percent: 70 }]); return { was: 40, now, goal: 70, there }; } });
  assert.equal(await setSlider(at(true, 70), "System Settings", 18, "70%"), "the slider went from 40% to 70%");
  await assert.rejects(setSlider(at(false, 40), "System Settings", 18, "70%"), /to 40% and no further/);
});
