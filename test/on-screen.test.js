// Words of a wait, looked for as a reader sees the window (src/on-screen.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOnScreen } from "../src/on-screen.js";
import { countingTowards } from "../src/counting.js";

const page = (n) => `Window: "Counter", App: Safari.\n\t25 container\n\t\t625 heading ${n}\n\t\t1925 button Stop`;

test("a number is found only where the page shows it", () => {
  assert.equal(isOnScreen(page(7), "25"), false, "item numbers are not words");
  assert.equal(isOnScreen(page(25), "25"), true);
  assert.equal(isOnScreen(page(125), "25"), false);
  assert.equal(isOnScreen(page("25.5"), "25"), false);
  assert.equal(isOnScreen(page(25), "# 25"), true, "a heading as the model sees it");
  assert.equal(isOnScreen(page(7), "# 25"), false);
  assert.equal(isOnScreen("\t9 text Order # 25", "# 25"), true);
});
test("words are found as before", () => {
  assert.equal(isOnScreen(page(7), "button Stop"), true);
  assert.equal(isOnScreen(page(7), "1925 button"), true);
  assert.equal(isOnScreen(page("Done now"), "# Done"), true);
  assert.equal(isOnScreen(page(7), "Finished"), false);
});
test("a heading that counts is waited for", () => {
  const c = countingTowards("# 25"); c(page(3));
  assert.equal(c(page(4)), true);
});
