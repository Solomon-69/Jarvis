// The Skip button of a YouTube advert is pressed while a video is in front, and nothing is looked for elsewhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AdSkipper } from "../src/popups/ads.js";

const world = (urls) => { let t = 0, i = 0; const ops = []; return { ops, ads: new AdSkipper({ now: () => t, wait: async (ms) => { t += ms; i++; }, x: { page: async () => ({ url: urls[Math.min(i, urls.length - 1)] }), op: async (o, a) => { ops.push([o, a.app]); return { pressed: ops.length === 2 ? "Skip" : "" }; } } }) }; };

test("skips on a video and stops when the page is another", async () => {
  const w = world(["https://www.youtube.com/watch?v=1", "https://www.youtube.com/watch?v=1", "https://www.youtube.com/watch?v=1", "https://example.com/"]);
  await w.ads.look("Safari");
  assert.equal(w.ops.length, 3);
});
test("looks for nothing on other pages or in other apps", async () => {
  const w = world(["https://example.com/"]);
  await w.ads.look("Safari"); await w.ads.look("Notes");
  assert.equal(w.ops.length, 0);
});
