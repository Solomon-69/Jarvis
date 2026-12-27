// The words of a page in which a fact stands (src/agent/look-up/facts.js), for facts and pages written in many ways.
import { test } from "node:test";
import assert from "node:assert/strict";
import { place } from "../src/agent/look-up/facts.js";
import { LOOKS, MORE_LOOKS } from "./look-up-variations.js";

for (const { name, facts, page, find } of [...LOOKS, ...MORE_LOOKS]) for (const [i, fact] of facts.entries()) test(`${name}: ${fact}${find[i] ? "" : " (not there)"}`, () => {
  const said = place(page, name, fact);
  if (find[i]) assert.match(said ?? "nothing", find[i]); else assert.equal(said, null);
  assert.ok((said ?? "").length <= 262); assert.doesNotMatch(said ?? "", name === "Panama Canal" ? /ZZZ/ : /Panama/);
  if (said) for (const l of said.replaceAll("…", "").split(": ")) assert.ok(page.replace(/\s+/g, " ").includes(l.trim()), "only words of the page");
});
