// Solomon, 1 January 2027: the original OpenSkydive logo never shows anywhere in Jarvis. Their name stays only as the licence's credit text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../app/", import.meta.url));
const files = (dir) => readdirSync(join(APP, dir), { recursive: true }).map((f) => join(dir, String(f)));

test("no pictures of the app's first look, no logo of its makers", () => {
  assert.ok(!existsSync(join(APP, "WhatsNew")));
  assert.ok(!files("Resources/Brands").some((f) => /mars|skydive/i.test(f)));
  assert.ok(!files("Sources").some((f) => /BrandRing/.test(f)));
});
test("their name is shown only in the credit, and no link leads to their page", () => {
  for (const f of files("Sources").filter((x) => x.endsWith(".swift"))) {
    const text = readFileSync(join(APP, f), "utf8");
    assert.ok(!/Mars-CRM-Agent/.test(text), f);
    for (const [said] of text.matchAll(/(?:Text|Label|Link|ui:|SettingLabel)\(? ?"[^"]*"(?:, "[^"]*")?/g)) assert.ok(!/open ?skydive|cielito/i.test(said) || /MIT licence/.test(said), `${f}: ${said}`);
  }
});
test("What's New shows the list of every version, the present one first", () => {
  const news = JSON.parse(readFileSync(join(APP, "../docs/product/news.json"), "utf8")), version = /^VERSION=(.+)$/m.exec(readFileSync(join(APP, "../tools/version.sh"), "utf8"))[1];
  assert.equal(news[0].version, version);
  assert.match(readFileSync(join(APP, "Sources/OpenSkydive/AppDelegate.swift"), "utf8"), /WhatsNewView\(news: News\.all\)/);
});
