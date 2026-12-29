// The list on the left of the settings stands where it is drawn: a ScrollView there hit-tested its rows 29 points above their picture (29 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the list on the left of the settings is no ScrollView", () => {
  const swift = readFileSync(new URL("../app/Sources/OpenSkydive/SettingsSidebar.swift", import.meta.url), "utf8");
  const sidebar = swift.slice(swift.indexOf("struct SettingsSidebar"), swift.indexOf("struct SidebarRow")).replace(/\/\/.*$/gm, "");
  assert.match(sidebar, /SidebarRow\(/);
  assert.doesNotMatch(sidebar, /\bScrollView\b/);
});
