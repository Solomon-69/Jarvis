import test from "node:test";
import assert from "node:assert/strict";
import { pdfHint } from "../src/fast/pdf-hint.js";

test("the first PDF by the menu is sent to save_pdf, the second goes through, other menus and apps always do", () => {
  const menu = "File > Export To > PDF…";
  for (const [step, app] of [[{ menu: "File > Export To > Word…" }, "Numbers"], [{ menu }, "Blender"], [{ click: "PDF" }, "Numbers"], [{ menu: "File > Open…" }, "TextEdit"]]) assert.equal(pdfHint(step, app, 1e6), null);
  assert.match(pdfHint({ menu }, "Numbers Creator Studio", 1e6), /save_pdf/);
  assert.equal(pdfHint({ menu }, "Numbers Creator Studio", 1e6 + 5000), null);
  assert.match(pdfHint({ menu: ["File", "Export as PDF…"] }, "com.apple.TextEdit", 1e6 + 300000), /save_pdf/);
});
