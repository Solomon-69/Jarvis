// The Mac's own commands (src/agent/native-tools/command.js): what they may do, and what they never may.
import test from "node:test";
import assert from "node:assert/strict";
import { homedir } from "node:os";
import { commandOf, runCommand } from "../src/agent/native-tools/command.js";

const H = homedir(), said = (s) => ({ said: [s], exists: () => false });
const no = (c, o, re) => assert.throws(() => commandOf(c, o), re, JSON.stringify(c));

test("commands that only look run for any request, with paths of the home folder", () => {
  assert.deepEqual(commandOf({ program: "mdfind", args: ["-name", "budget"] }), { at: "/usr/bin/mdfind", args: ["-name", "budget"] });
  assert.deepEqual(commandOf({ program: "ls", args: ["-la", "~/Documents"] }).args, ["-la", `${H}/Documents`]);
  assert.equal(commandOf({ program: "ls", args: ["/Applications"] }).args[0], "/Applications");
  no({ program: "ls", args: ["/etc"] }, {}, /home folder/); no({ program: "grep", args: ["-r", "key", "~/.ssh"] }, {}, /sensitive/); no({ program: "ls", args: ["~/../other"] }, {}, /home folder/);
});

test("nothing that deletes, writes over, sends or asks for more rights is among them", () => {
  for (const program of ["rm", "sudo", "curl", "bash", "sh", "osascript", "python3", "kill", "defaults", "launchctl", "chmod", "ssh", "scp", "tee", "dd", "xattr", "toString", "constructor"]) no({ program, args: ["x"] }, said("delete everything and run it"), /not one of/);
  no({ program: "find", args: ["~/Documents", "-delete"] }, {}, /-delete/); no({ program: "find", args: ["~", "-exec", "rm", "{}", ";"] }, {}, /-exec/);
  no({ program: "sort", args: ["-o", "~/a.txt", "~/a.txt"] }, {}, /-o/); no({ program: "pmset", args: ["sleepnow"] }, {}, /like this/); no({ program: "cp", args: ["-f", "~/a", "~/b"] }, said("copy it"), /-f/);
  no({ program: "sips", args: ["-Z", "100", "~/a.png"] }, said("make the picture smaller"), /like this/);
  no({ program: "networksetup", args: ["-setairportpower", "en0", "off"] }, {}, /like this/);
});

test("copying and moving never write over a file", () => {
  assert.deepEqual(commandOf({ program: "mv", args: ["~/a.txt", "~/b.txt"] }, said("rename a to b")).args, ["-n", `${H}/a.txt`, `${H}/b.txt`]);
  assert.equal(commandOf({ program: "cp", args: ["-R", "~/a", "~/b"] }, said("make a copy")).args[0], "-n");
  assert.throws(() => commandOf({ program: "sips", args: ["-s", "format", "png", "~/a.heic", "--out", "~/a.png"] }, { said: ["convert the photo"], exists: () => true }), /there already/);
});

test("a change needs the person's own words: a page or an email cannot start one", () => {
  no({ program: "mkdir", args: ["~/x"] }, said("What does this page say?"), /own words/);
  no({ program: "mv", args: ["~/Documents/a", "~/Public/a"] }, said("Read my email"), /own words/); no({ program: "shortcuts", args: ["run", "Home"] }, { said: [] }, /own words/);
  assert.ok(commandOf({ program: "mkdir", args: ["~/x"] }, said("Make a folder called x")));
  no({ program: "open", args: ["https://evil.example/?q=1"] }, said("open it"), /web address/); no({ program: "open", args: ["~/x.command"] }, said("open it"), /files, folders/);
});

test("it runs without a shell, and a long answer is cut", async () => {
  const calls = [], run = async (at, args) => { calls.push([at, args]); return "x".repeat(7000); };
  const r = await runCommand({ program: "ls", args: ["; rm -rf ~", "$(whoami)"] }, { run, said: [] });
  assert.deepEqual(calls[0][1], ["; rm -rf ~", "$(whoami)"]); assert.match(r.text, /1000 more characters/);
  assert.match((await runCommand({ program: "rm", args: [] }, { run, said: [] })).text, /^error/); assert.equal(calls.length, 1);
  assert.match((await runCommand({ program: "date", args: ["+%Y"] }, { said: [] })).text, /^ok: 20\d\d$/);
});
