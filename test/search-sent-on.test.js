import { test } from "node:test";
import assert from "node:assert/strict";
import { awaitLoaded, sentOn } from "../src/agent/weblink.js";

test("the same Wikipedia search twice: the article it leads to is there already", async () => {
  let t = 0;
  const was = "https://en.wikipedia.org/wiki/Volcano", target = { url: "https://en.wikipedia.org/w/index.php?search=volcanoes", query: "volcanoes", host: "en.wikipedia.org" };
  const opts = (title) => ({ page: async () => ({ url: was, title, loaded: true }), now: () => t, sleep: async (ms) => { t += ms; } });
  assert.equal((await awaitLoaded("com.apple.Safari", was, target, opts("Volcano - Wikipedia")))?.title, "Volcano - Wikipedia");
  assert.ok(t < 3000);
  t = 0;
  assert.ok(!(await awaitLoaded("com.apple.Safari", was, target, opts("Mars - Wikipedia")))?.title);
});
test("only a title that has the word of the search", () => {
  assert.ok(sentOn("volcanoes", "Volcano - Wikipedia")); assert.ok(!sentOn("volcanoes", "Mars - Wikipedia")); assert.ok(!sentOn(undefined, "Mars"));
});
