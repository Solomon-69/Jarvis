// An address of the Mac's own app is opened in that app, whichever word it was given in (Maps, 27 Dec 2026: refused twice, then typed by hand for 150 s).
import test from "node:test";
import assert from "node:assert/strict";
import { appOfAddress, throughApp } from "../src/maps/app-links.js";
import { runCommand } from "../src/agent/native-tools/command.js";

const ROUTE = "maps://?saddr=Kyoto+Station&daddr=Fushimi+Inari+Taisha&dirflg=r", REAL = "https://maps.apple.com/?saddr=Kyoto+Station&daddr=Fushimi+Inari+Taisha&dirflg=r";

test("a route given as the app, the address or the file goes to Maps", () => {
  for (const given of [{ app: ROUTE }, { app: "Maps", url: ROUTE }, { app: "Safari", url: REAL }, { app: "Maps", file: ROUTE }]) assert.deepEqual(throughApp(given), { app: "Maps", url: undefined, file: REAL });
});

test("apps, pages and files stay what they are", () => {
  for (const given of [{ app: "Maps", url: undefined, file: undefined }, { app: "Safari", url: "https://www.openstreetmap.org/directions", file: undefined }, { app: "Preview", url: undefined, file: "~/Desktop/maps.pdf" }]) assert.deepEqual(throughApp(given), given);
  assert.equal(appOfAddress("https://example.com/maps://"), null);
});

test("the command open takes such an address too, and nothing else new", async () => {
  const ran = [], run = async (at, args) => { ran.push([at, ...args]); return ""; };
  assert.match((await runCommand({ program: "open", args: [ROUTE] }, { run, said: [] })).text, /^ok: Maps/);
  assert.deepEqual(ran, [["/usr/bin/open", "-a", "Maps", REAL]]);
  assert.match((await runCommand({ program: "open", args: ["https://example.com/"] }, { run, said: [] })).text, /^error/);
  assert.equal(ran.length, 1);
});

test("open_app hands the route to Maps and does not wait for a window with the address as its name", async () => {
  const { ToolFacade } = await import("../src/agent/delegate-tools.js").then((m) => ({ ToolFacade: Object.values(m).find((v) => v?.prototype?.open) }));
  assert.ok(ToolFacade, "the tools have an open()");
  const src = ToolFacade.prototype.open.toString();
  assert.ok(src.indexOf("throughApp(") < src.indexOf("mailto"), "put right before anything else reads it");
  assert.ok(src.indexOf("appOfAddress(file)") < src.indexOf("fileShown("), "answered before the wait");
});
