// The native executor's generic seams that only a name lookup or a remembered size reaches (executor/native.js, tools.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { NativeExecutor } from "../src/executor/native.js";
import { Runtime } from "../src/tools.js";

test("an app name the helper cannot launch is found in the app lookup and asked again", async () => {
  const sent = [];
  const x = new NativeExecutor({}, () => {}, {
    findApp: async (name) => (name === "剪映" ? "C:\\Apps\\JianyingPro.exe" : null),
    client: { connected: true, call: async (op, args) => { sent.push(args.app); if (args.app === "剪映") throw new Error("not-found: no running app or program named 剪映"); return { text: "Window: ok" }; } },
  });
  assert.equal(await x.ax("剪映"), "Window: ok");
  assert.equal(await x.ax("剪映"), "Window: ok"); // remembered: no second miss
  assert.deepEqual(sent, ["剪映", "C:\\Apps\\JianyingPro.exe", "JianyingPro.exe"]);
});

test("a remembered image that is not running sends the name back to the app lookup; a launcher's elevated moment is waited out", async () => {
  const sent = [];
  let running = false;
  let launches = 0;
  const x = new NativeExecutor({}, () => {}, {
    findApp: async (name) => (name === "剪映" ? "C:\\Apps\\JianyingPro.exe" : null),
    client: { connected: true, call: async (op, args) => {
      sent.push(args.app);
      if (args.app === "C:\\Apps\\JianyingPro.exe") { launches++; running = true; throw new Error("permission: elevated (jianyingpro.exe)"); }
      if (!running || args.app === "剪映") throw new Error(`not-found: no running app or program named ${args.app}`);
      return { text: "Window: ok" };
    } },
  });
  x.settleMs = 1;
  x.found.set("剪映", "JianyingPro.exe"); // remembered from an earlier launch; the app has quit since
  assert.equal(await x.ax("剪映"), "Window: ok");
  assert.equal(launches, 1);
  assert.deepEqual(sent, ["JianyingPro.exe", "C:\\Apps\\JianyingPro.exe", "JianyingPro.exe"]);
});

test("an app's screenshots keep the max_width last asked for it", () => {
  const keep = Runtime.prototype.keepWidth;
  const rt = {};
  assert.deepEqual(keep.call(rt, "act", { app: "mspaint.exe", steps: [] }), { app: "mspaint.exe", steps: [] });
  keep.call(rt, "observe", { app: "mspaint.exe", screenshot: true, max_width: 1000 });
  assert.equal(keep.call(rt, "act", { app: "mspaint.exe", steps: [] }).max_width, 1000);
  assert.equal(keep.call(rt, "observe", { app: "剪映" }).max_width, undefined);
  assert.equal(keep.call(rt, "act", { app: "mspaint.exe", max_width: 1280 }).max_width, 1280);
  assert.equal(keep.call(rt, "observe", { app: "mspaint.exe" }).max_width, 1280);
});

test("a point counts in the newest picture of the app, whichever of its names the picture was taken under", async () => {
  const pids = { Safari: 7, "com.apple.Safari": 7, Notes: 9 };
  const x = new NativeExecutor({}, () => {}, {
    names: { resolve: async (n) => n },
    client: { connected: true, call: async (op, a) => (op === "pid" ? { pid: pids[a.app] ?? 0 } : { png: "", width: a.max_width ?? 2940, height: 720, window: { id: pids[a.app] * 10 } }) },
  });
  await x.capture("com.apple.Safari");
  await x.capture("Safari", false, 1280);
  await x.capture("Notes", false, 900);
  await x.samePicture("com.apple.Safari");
  assert.equal(x.lastSize("com.apple.Safari").width, 1280);
  await x.capture("com.apple.Safari");
  await x.samePicture("com.apple.Safari"); // its own is the newest now
  assert.equal(x.lastSize("com.apple.Safari").width, 2940);
  assert.equal(x.lastSize("Notes").width, 900);
});
