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

test("the same words in another dress are on the screen too, and nothing else is", () => {
  assert.equal(isOnScreen("\t3 text \u200e26\u202f301\u202f282\u202f034", "26 301 282 034"), true, "narrow spaces of a French number");
  assert.equal(isOnScreen("\t3 text 26,301,282,034", "26 301 282 034"), true);
  assert.equal(isOnScreen("\t3 text 126,301,282,034", "26 301 282 034"), false);
  assert.equal(isOnScreen("\t3 text 26,301,282,034,5", "26 301 282 034"), false);
  assert.equal(isOnScreen("\t3 text 1.234", "1,234"), false, "a decimal is no thousand");
  assert.equal(isOnScreen("\t3 text From SEK\u00a0240", "SEK 2"), true);
  assert.equal(isOnScreen("\t3 button SURFACE", "DESCEND|SURFACE|RESULT|SEE "), true, "one of several, as in read");
  assert.equal(isOnScreen("\t3 button Dive", "DESCEND|SURFACE|RESULT|SEE "), false);
  assert.equal(isOnScreen("\t3 text a|b", "x|"), false);
});
