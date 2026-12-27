// Asked for quieter, it got louder: "twenty" was heard as "80" (src/agent/native-tools/direction.js).
import test from "node:test";
import assert from "node:assert/strict";
import { against, wayTo } from "../src/agent/native-tools/direction.js";
import { runMacSettings } from "../src/agent/native-tools/macsettings.js";
import { withRules } from "../src/rules/index.js";

const said = (t) => ({ said: [t], skipped: [] });
/** A Mac at `level` whose volume can be set by AppleScript. */
const mac = (level) => { const sets = []; return { sets, run: async (_bin, a) => { const m = /set volume output volume (\d+)/.exec(a.join(" ")); if (m) { level = +m[1]; sets.push(level); } return /output muted of s/.test(a.join(" ")) ? `${level},false` : `${level}`; } }; };

test("which way the words go", () => {
  assert.equal(wayTo(80, ["Turn the sound down to 80%"]), "down");
  assert.equal(wayTo(20, ["Turn the volume up to twenty percent"]), "up");
  assert.equal(wayTo(30, ["Scroll down and set the volume to 30"]), null);
  assert.equal(wayTo(30, ["Set the volume to 30"]), null);
  assert.equal(wayTo(15, ["Open Notes", "Baisse le son a 15"]), "down");
});
test("down never ends above, up never below", async () => {
  const m = mac(40);
  const { text } = await withRules(said("Turn the sound down to 80%."), () => runMacSettings({ volume: "80" }, { run: m.run }));
  assert.match(text, /^error: nothing was changed.*80 percent is more than now.*volume is 40 percent/); assert.deepEqual(m.sets, []);
  assert.match((await withRules(said("Turn the volume up to 20."), () => runMacSettings({ volume: "20" }, { run: m.run }))).text, /^error: nothing was changed/);
  assert.deepEqual(m.sets, []);
});
test("the right way, no direction, and taking back go on as before", async () => {
  const m = mac(40);
  assert.match((await withRules(said("Turn the sound down to twenty percent."), () => runMacSettings({ volume: "20" }, { run: m.run }))).text, /^ok: the volume is 20%/);
  assert.match((await withRules(said("Set the volume to 60."), () => runMacSettings({ volume: "60" }, { run: m.run }))).text, /^ok: the volume is 60%/);
  assert.match((await withRules(said("Turn it down to 60."), () => runMacSettings({ volume: "60" }, { run: m.run }))).text, /^ok/); // it is there already
  assert.match((await withRules(said("Turn the sound down to 20."), () => runMacSettings({ volume: "70" }, { run: m.run, said: [] }))).text, /^ok: the volume is 70%/);
});
test("brightness by the same rule", () => {
  assert.match(against("screen brightness", 90, 50, ["Turn the brightness down to ninety percent"]), /ask in one short sentence/);
  assert.equal(against("screen brightness", 30, 50, ["Make the screen darker, 30 percent"]), null);
});
