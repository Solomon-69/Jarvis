import { test } from "node:test";
import assert from "node:assert/strict";
import { firstOpenBox, watchFirstOpen } from "../src/agent/first-open.js";

const box = (more = {}) => ({ id: "1", app: "com.apple.coreservices.uiagent", kind: "system", signer: "apple", title: "", buttons: ["Cancel", "Open"],
  text: "“Memo” is an app downloaded from the Internet. Are you sure you want to open it? Safari downloaded this file today at 21:28. Apple checked it for malicious software and none was detected.", ...more });

test("the box of an app the person asked for from GitHub is answered with Open", async () => {
  const pressed = [], x = { popups: async () => (pressed.length ? [] : [box()]), popupPress: async (_a, p, b) => { pressed.push(b); return { result: "closed" }; } };
  assert.equal(await watchFirstOpen("Go to GitHub and download Memo", x, { every: 1 }), true);
  assert.deepEqual(pressed, ["Open"]);
});

test("any other box, app or maker is left alone", () => {
  const said = "download Memo from GitHub";
  assert.equal(firstOpenBox(box(), said), true);
  for (const p of [box({ password: true }), box({ signer: "" }), box({ kind: "app" }), box({ text: box().text.replace("Memo", "Other") }), box({ text: "“Memo” is an app downloaded from the Internet. Are you sure you want to open it?" }),
    box({ text: "“Memo” would like to access files in your Documents folder." }), box({ text: "“Memo” cannot be opened because the developer cannot be verified." })]) assert.equal(firstOpenBox(p, said), false, p.text);
  assert.equal(watchFirstOpen("open Memo", { popups: async () => [box()] }), null);
});
