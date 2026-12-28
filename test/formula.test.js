import { test } from "node:test";
import assert from "node:assert/strict";
import { CellError, Unknown, parse, round, shift, work } from "../src/agent/native-tools/formula.js";

const S = { Costs: [["Rent", 800, "home", 0.1], ["Coffee", 3.5, "food", null], ["Bread", 2.5, "food", ""], ["Tax", null, "7", true]], "My list": [["a", 1], ["b", 2]] };
const cell = (s, c, r) => S[s]?.[r - 1]?.[c - 1] ?? null, used = (s) => ({ c: S[s]?.[0].length ?? 0, r: S[s]?.length ?? 0 });
const names = new Map([["rate", "Costs!$D$1"]]), go = (f) => work(parse(f, names), { cell, used, sheet: "Costs" });
const same = (list) => { for (const [f, v] of list) assert.deepEqual([f, go(f)], [f, v]); };

test("sums, rules and small sums, as Excel does them", () => {
  same([["SUM(B1:B4)", 806], ["=SUM(B:B)*2", 1612], ['SUM(B1,"3",TRUE)', 804], ["AVERAGE(B1:B4)", 806 / 3], ["COUNTA(A1:C4)", 11], ["COUNT(A1:D4)", 4], ['SUMIF(C1:C4,"food",B1:B4)', 6], ['SUMIF(C:C,"FOOD",B:B)', 6],
    ['SUMIF(B1:B4,">3")', 803.5], ['COUNTIF(A1:A4,"*e*")', 3], ["COUNTIF(C1:C4,7)", 1], ['COUNTIF(C1:C4,"<>food")', 2], ['SUMIFS(B1:B4,C1:C4,"food",B1:B4,">3")', 3.5], ["SUMPRODUCT(B1:B2,B1:B2)", 640012.25], ["MAX(B1:B4)-MIN(B1:B4)", 797.5]]);
});

test("signs and their order", () => {
  same([["-2^2", 4], ["2^3^2", 64], ["1+2*3", 7], ["(1+2)*3", 9], ["10%*50", 5], ['"a"&1+1', "a2"], ["1=1", true], ['"A"="a"', true], ['5>"a"', false], ["0.1+0.2-0.3", 0], ["B4+1", 1], ['B4=""', true], ["-B1", -800], ["2*-3", -6]]);
});

test("names, other sheets, choices and searches", () => {
  same([["B1*rate", 80], ["'My list'!B2+1", 3], ['IF(B1>500,"high","low")', "high"], ["IF(B1<500,1)", false], ['IFERROR(1/0,"none")', "none"], [`VLOOKUP("b",'My list'!A1:B2,2,FALSE)`, 2], ['INDEX(B1:B4,MATCH("Bread",A1:A4,0))', 2.5],
    ["AND(B1>1,B2>1)", true], ["OR(B1<1,B2<1)", false], ["ROUND(1.005,2)", 1.01], ["ROUND(-2.5,0)", -3], ["ROUND(1234,-2)", 1200], ["MOD(-1,3)", 2], ["round(pmt(3.4%/12,240,-180000),2)", 1034.7]]);
});

test("Excel's errors are errors, and what is not known is never guessed", () => {
  for (const [f, code] of [["1/0", "#DIV/0!"], ['"x"+1', "#VALUE!"], [`VLOOKUP("z",'My list'!A1:B2,2,0)`, "#N/A"], ["AVERAGE(A1:A2)", "#DIV/0!"], ["#REF!+1", "#REF!"]]) assert.throws(() => go(f), (e) => e instanceof CellError && e.code === code, f);
  for (const f of ["XIRR(A1:A2,B1:B2)", "Table1[Amount]", "SUM(", "[1]Other!A1", "OFFSET(A1,1,1)", "VLOOKUP(5,A1:B3,2)", "unknown_name", "A1:A3+1", '"1,234"+1', 'SUMIF(A1:A4,">1/2/2026",B1:B4)', "A1 A2", "TODAY()"]) assert.throws(() => go(f), Unknown, f);
});

test("a formula copied down and to the right", () => {
  assert.equal(shift(`B2*$C$1+SUM(D$2:D2)&"B2"&'B2'!A1+LOG10(A1)`, 1, 1), `C3*$C$1+SUM(E$2:E3)&"B2"&'B2'!B2+LOG10(B2)`);
  assert.equal(shift("SUM(A:A)+SUM($A:B)+SUM(2:3)+Sheet1!Z9", 1, 1), "SUM(B:B)+SUM($A:C)+SUM(3:4)+Sheet1!AA10");
  assert.equal(shift("A1", -1, 0), "#REF!");
});

test("rounding goes by the number that is seen", () => { assert.deepEqual([round(2.675, 2), round(1e-9, 2), round(1.45, 1)], [2.68, 0, 1.5]); });
