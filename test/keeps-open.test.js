// Programs that watch or control the Mac stay open (src/agent/keeps-open.js).
import test from "node:test";
import assert from "node:assert/strict";
import { unnamedWatcher, watchesMac } from "../src/agent/keeps-open.js";
import { closeAll } from "../src/agent/native-tools/close-all.js";
import { AppLimit } from "../src/agent/app-limit.js";

const user = (content) => [{ role: "user", content }];

test("programs to watch, control or record the Mac are known, ordinary ones are not", () => {
  for (const name of ["TerminalMacGuest", "Screen Sharing", "TeamViewer", "AnyDesk", "OBS", "VNC Viewer", "Microsoft Remote Desktop"]) assert.ok(watchesMac({ name }), name);
  assert.ok(watchesMac({ name: "Partage d’écran", id: "com.apple.ScreenSharing" }));
  for (const name of ["Terminal", "Notes", "Observatory", "Reminders", "Calculator"]) assert.ok(!watchesMac({ name }), name);
});

test("the AI may quit one only when the person names it", () => {
  assert.ok(unnamedWatcher("TerminalMacGuest", user("Close every window that is open, but keep unsaved text.")));
  assert.ok(!unnamedWatcher("Screen Sharing", user("Please quit Screen Sharing")));
  assert.ok(!unnamedWatcher("Notes", user("Close everything")));
});

test("closing everything leaves it open; named, it is closed", { skip: process.platform !== "darwin" }, async () => {
  const open = new Set(["Notes", "TerminalMacGuest"]);
  const x = { op: async (op, a) => (op === "pid" ? { pid: open.has(a.app) ? 5 : 0 } : {}), quit: async (a) => { open.delete(a); return { state: "quit" }; }, popups: async () => [] };
  const run = async () => JSON.stringify([...open].map((a) => ({ name: a, id: a, front: false })));
  const r = await closeAll({}, { run, rt: { executor: x } });
  assert.deepEqual([...open], ["TerminalMacGuest"]);
  assert.match(r.text, /closed but TerminalMacGuest/);
  await closeAll({ only: ["TerminalMacGuest"] }, { run, rt: { executor: x } });
  assert.equal(open.size, 0);
});

test("the app limit never closes it", async () => {
  const asked = [], l = new AppLimit({ op: async (op) => { asked.push(op); return {}; } });
  assert.equal(await l.close({ name: "AnyDesk", id: "com.philandro.anydesk" }), false);
  assert.deepEqual(asked, []);
});
