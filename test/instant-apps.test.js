import { test } from "node:test";
import assert from "node:assert/strict";
import { appsPlan } from "../src/agent/instant-apps.js";

const find = (n) => ({ memo: "Memo", awayke: "Awayke" })[String(n).toLowerCase()] ?? null;
const plan = (t) => appsPlan(t, find, "me");

test("delete, download, install and turn on are read in one go", () => {
  const p = plan("Delete Memo, download it from GitHub, install it and turn it on");
  assert.equal(p.app, "Memo");
  assert.deepEqual(p.calls, [{ name: "app_web", args: { name: "Memo", owner: "me", replace: true } }]);
  assert.ok(plan("quit Awayke and delete it from my applications folder, then go to GitHub, download Awayke from GitHub, open it and turn it on"));
});

test("an app that is there is never binned unasked, and more than this plan does goes to the brain", () => {
  assert.equal(plan("download Memo from GitHub"), null);
  assert.equal(plan("delete the report and download Memo from GitHub"), null);
  assert.equal(plan("delete Awayke and download Memo from GitHub"), null);
  assert.equal(plan("delete Memo, download it from GitHub and email it to Sam"), null);
  assert.equal(plan("reinstall Jarvis from GitHub"), null);
  assert.equal(appsPlan("delete Memo and download it from GitHub", find, undefined), null);
  assert.equal(plan("download Roomy from GitHub and open it").calls[0].args.replace, false);
});
