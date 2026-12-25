// Cells in the region's own writing (src/platform/number-format.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { localCell, localRows } from "../src/platform/number-format.js";

test("numbers and formulas follow the region, other text stays", () => {
  for (const [given, comma] of [["240.00", "240,00"], ["-3.5", "-3,5"], ["€12.75", "€12,75"], ["12.5 %", "12,5 %"], ["1,234.50", "1234,50"], ["42", "42"], ["=SUM(B2:B6)", "=SUM(B2:B6)"],
    ["=ROUND(B2*1.2,1)", "=ROUND(B2*1,2;1)"], ['=IF(A1>2.5,"a, b",0)', '=IF(A1>2,5;"a, b";0)'], ["v1.2.3", "v1.2.3"], ["Order 4.2 kg", "Order 4.2 kg"], ["", ""]]) {
    assert.equal(localCell(given, ","), comma, given);
    assert.equal(localCell(given, "."), given);
  }
  assert.deepEqual(localRows([["A", "1.5"]], ","), [["A", "1,5"]]);
});
