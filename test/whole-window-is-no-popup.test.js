import { test } from "node:test";
import assert from "node:assert/strict";
import { wayOut } from "../src/popups/page.js";
import { wallIn } from "../src/popups/watch.js";

const tree = (...inside) => ["0 dialog Pancakes | Good Food, ID: SafariWindow?UUID=1", "\t1 button Description: Dismiss Ad Banner", "\t2 HTML content Description: Pancakes", "\t\t3 button More", "\t\t4 text Value: We use cookies", ...inside].join("\n");
test("the browser's own window is no pop-up, its page menu is not pressed", () => {
  assert.notEqual(wayOut(tree())?.label, "more");
  assert.notEqual(wayOut(tree("\t\t5 dialog Cookies", "\t\t\t6 button More", "\t\t\t7 text Value: cookies"))?.label, "more");
});
test("a real cookie question in it is still answered", () => {
  assert.equal(wayOut(tree("\t\t5 dialog Cookies", "\t\t\t6 button Reject all", "\t\t\t7 text Value: cookies")).label, "reject all");
  assert.equal(wayOut(tree("\t\t5 dialog Cookies", "\t\t\t6 button More options", "\t\t\t7 text Value: cookies")).label, "more options");
});
test("an accept-or-pay wall is said to the agent, an ordinary page is not", () => {
  const wall = ["\t\t5 HTML content", "\t\t\t6 button Reject & Pay", "\t\t\t7 button Accept All & Continue", "\t\t\t8 text Value: cookies and 133 partners"];
  assert.match(wallIn(tree(...wall)), /another site/);
  assert.equal(wallIn(tree()), ""); assert.equal(wallIn("0 window Notes"), "");
});
