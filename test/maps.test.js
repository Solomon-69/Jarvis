import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.OPENSKYDIVE_LOG_DIR = mkdtempSync(join(tmpdir(), "maps-"));
const { cleanMenus, cleanControls, learn, appMap, leftOut } = await import("../src/maps/apps.js");
const { appText, siteText, sitesIn, appsIn } = await import("../src/maps/index.js");
const { remember, routesFor, plainStep } = await import("../src/maps/routes.js");
const { tokens, wanted, best } = await import("../src/maps/words.js");
const { onlyOpen } = await import("../src/maps/sweep.js");
const { moveToSonnet } = await import("../src/agent/settings.js");

test("menus keep commands and leave out what is the person's", () => {
  const got = cleanMenus([{ path: ["File", "Export To", "PDF…"] }, { path: ["File", "Save…"], key: "cmd+s" }, { path: ["History"], holds: true }, { path: ["Safari", "Settings for bank.example.com…"] },
    { path: ["File", "Open", "holiday.pdf"] }, { path: ["Edit", "Undo Typing “Dear Ann”"] }, { path: ["View", "ann@example.com"] }]);
  assert.deepEqual(got, [["File > Export To > PDF…"], ["File > Save…", "cmd+s"], ["Safari > Settings for this website…"]]);
});

test("controls come from round the work, never from lists, pages or documents", () => {
  const tree = ["0 standard window Letters", "\t1 toolbar", "\t\t2 button Description: Share", "\t\t3 search text field Description: Search", "\t4 outline", "\t\t5 row", "\t\t\t6 button Ann Smith", "\t7 text entry area Dear Ann", "\t8 button Bold"].join("\n");
  assert.deepEqual(cleanControls(tree), ["button Share", "search field Search", "button Bold"]);
});

test("a learned map is kept by version and gives the lines that fit the words", async () => {
  const x = { menus: async () => [{ path: ["File", "Export To", "PDF…"] }, { path: ["Table", "Sort Rows"] }, { path: ["Edit", "Copy"], key: "cmd+c" }], ax: async () => "0 standard window A\n\t1 button Chart" };
  await learn(x, { id: "test.numbers", name: "Tables", version: "3.1" });
  const m = appMap("test.numbers");
  assert.equal(m.version, "3.1");
  assert.match(appText(m, wanted("sort the rows by price")), /^Tables: menu commands that may fit: Table > Sort Rows$/);
  assert.match(appText(m, wanted("make a pdf of it")), /Export To > PDF/);
  assert.equal(await learn(x, { id: "com.apple.Terminal", name: "Terminal" }), null);
  assert.ok(leftOut("com.apple.Passwords", "Passwords"));
});

test("a way that worked is kept without what was typed or named, and comes back for a like request", () => {
  const did = [{ app: "test.numbers", steps: [{ menu: "Table > Sort Rows" }, { type: "secret words" }, { click: "Ann Smith" }, { key: "Return" }] }];
  const row = remember("sort the rows of the Smith table by price please", did, 4000);
  const kept = JSON.stringify(row);
  assert.doesNotMatch(kept, /secret|Smith|smith/);
  assert.deepEqual(row.parts[0].steps, ["menu Table > Sort Rows", "type <text>", "press <name>", "key Return"]);
  assert.match(routesFor(tokens("sort these rows by price in the table"), { apps: ["test.numbers"] })[0], /Tables: menu Table > Sort Rows/);
  assert.deepEqual(routesFor(tokens("sort the rows"), { apps: ["other"] }), []);
  assert.equal(plainStep({ save: { name: "x" } }, new Set()), "save <name, folder>");
});

test("apps are known by their names in the words", () => {
  const list = [{ name: "Notes", path: "/n" }, { name: "Microsoft Word", path: "/w" }, { name: "Pages Creator Studio", path: "/p" }];
  assert.deepEqual(appsIn("write it in Word and then in pages", list).map((a) => a.path).sort(), ["/p", "/w"]);
  assert.deepEqual(appsIn("take some notes about the word", list).map((a) => a.path), []);
});

test("a site's lines say how to search, sort and refuse cookies", () => {
  const t = siteText("shop.example", { s: "https://shop.example/s?k={{{s}}}", sort: { p: "s", o: [["Price: Low to High", "price-asc"]] }, l: [["Deals", "/deals"]], no: "Reject all" }, wanted("cheapest torch"));
  assert.match(t, /s\?k=WORDS/); assert.match(t, /&s= one of price-asc \(Price: Low to High\)/); assert.match(t, /press "Reject all"/);
  assert.ok(Array.isArray(sitesIn("on YouTube, find a video")));
  assert.deepEqual(best(wanted("rotate the photo"), ["Tools > Rotate Right", "File > Close"], (n) => n, 3), ["Tools > Rotate Right"]);
});

test("an older install moves to Sonnet 5.6 on high once, and a later pick stays", () => {
  const file = join(mkdtempSync(join(tmpdir(), "cfg-")), "config.json");
  writeFileSync(file, JSON.stringify({ provider: "a", agent: { claudeModel: "haiku", claudeEffort: "low", decider: "auto" } }));
  const rt = { cfg: { file, agent: {} } };
  assert.equal(moveToSonnet(rt), true);
  const now = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(now.agent.claudeModel, undefined); assert.equal(now.agent.decider, "auto"); assert.equal(now.provider, "a");
  writeFileSync(file, JSON.stringify({ ...now, agent: { ...now.agent, claudeModel: "opus" } }));
  assert.equal(moveToSonnet(rt), false);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).agent.claudeModel, "opus");
});

test("cameras and browsers are never opened to be learned", () => {
  for (const a of [{ id: "com.apple.FaceTime", name: "FaceTime" }, { id: "com.apple.PhotoBooth", name: "Photo Booth" }, { id: "com.google.Chrome", name: "Google Chrome" }, { id: "com.apple.Safari", name: "Safari" }]) assert.ok(onlyOpen(a), a.name);
  assert.equal(onlyOpen({ id: "com.apple.Notes", name: "Notes" }), false);
});

test("a control that was not there has the app looked at again", async () => {
  const { afterRun } = await import("../src/maps/after.js");
  const { installed } = await import("../src/maps/apps.js"), { infoOf } = await import("../src/maps/bundles.js");
  const a = installed().map((i) => ({ ...i, ...infoOf(i.path) })).find((i) => i.id === "com.apple.TextEdit");
  if (!a) return;
  let looked = 0;
  const x = { menus: async () => { looked++; return [{ path: ["File", "New"] }]; }, ax: async () => "" };
  const run = (o) => ({ rt: { engine: { x }, run: (fn) => fn(), log() {} }, did: [{ app: a.id, steps: [{ menu: "File > New" }] }], latest: new Map(), said: ["write a letter to the harbour"], ...o });
  await afterRun(run(), true); await afterRun(run(), true);
  assert.equal(looked, 1);
  await afterRun(run({ missed: new Set([a.id]) }), false);
  assert.equal(looked, 2);
});
