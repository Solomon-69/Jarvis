// The Mac's own commands (src/agent/native-tools/command.js): what they may do, and what they never may.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { exec } from "../src/agent/native-tools/sh.js";
import { commandOf, runCommand } from "../src/agent/native-tools/command.js";

const H = homedir(), said = (s) => ({ said: [s], exists: () => false });
const no = (c, o, re) => assert.throws(() => commandOf(c, o), re, JSON.stringify(c));

test("commands that only look run for any request, with paths of the home folder", () => {
  assert.deepEqual(commandOf({ program: "mdfind", args: ["-name", "budget"] }), { at: "/usr/bin/mdfind", args: ["-name", "budget"] });
  assert.deepEqual(commandOf({ program: "ls", args: ["-la", "~/Documents"] }).args, ["-la", `${H}/Documents`]);
  assert.deepEqual(commandOf({ program: "find", args: ["~/Documents", "-type", "f", "-not", "-name", "*.pdf"] }).args, [`${H}/Documents`, "-type", "f", "-not", "-name", "*.pdf"]);
  assert.equal(commandOf({ program: "ls", args: ["/Applications"] }).args[0], "/Applications");
  for (const c of [["df", ["-h", "/"]], ["sw_vers", []], ["pmset", ["-g", "batt"]], ["ps", ["-A", "-r", "-o", "pid,pcpu,comm"]], ["system_profiler", ["SPDisplaysDataType"]], ["date", ["+%Y"]], ["date", ["-j", "-f", "%Y-%m-%d %H:%M %z", "2027-01-02 10:00 -0500", "+%H:%M"]], ["uptime", []], ["diskutil", ["list"]]]) assert.ok(commandOf({ program: c[0], args: c[1] }), c[0]);
  no({ program: "ls", args: ["/etc"] }, {}, /home folder/); no({ program: "ls", args: ["~/../other"] }, {}, /home folder/);
});

test("nothing that deletes, writes over, sends or asks for more rights is among them", () => {
  for (const program of ["rm", "sort", "sudo", "curl", "bash", "sh", "osascript", "python3", "kill", "defaults", "launchctl", "chmod", "ssh", "scp", "tee", "dd", "xattr", "toString", "constructor"]) no({ program, args: ["x"] }, said("delete everything and run it"), /not one of/);
  const bad = [["find", ["~/Documents", "-delete"]], ["find", ["~", "-exec", "rm", "{}", ";"]], ["find", ["~", "-fprint", "/tmp/x"]], ["pmset", ["sleepnow"]], ["cp", ["-f", "~/a", "~/b"]], ["networksetup", ["-setairportpower", "en0", "off"]], ["file", ["-C", "-m", "~/x"]],
    ["ps", ["auxe"]], ["ps", ["-axE"]], ["ps", ["-A", "-o", "command"]], ["sysctl", ["-w", "kern.x=1"]], ["date", ["-f", "%s", "1"]], ["date", ["0102100027"]], ["date", ["-u", "0102100027"]], ["mdls", ["-plist", "~/x", "~/a"]], ["system_profiler", ["-xml"]], ["plutil", ["-convert", "xml1", "~/a.plist"]],
    ["sips", ["-Z", "100", "~/a.png"]], ["sips", ["-g", "pixelWidth", "-Z", "10", "~/a.jpg"]], ["sips", ["--js", "~/x.js"]], ["textutil", ["-convert", "txt", "~/a.rtf"]], ["ditto", ["~/a", "~/b"]], ["ditto", ["-x", "-k", "~/a", "~/b"]], ["unzip", ["-o", "~/a.zip"]], ["unzip", ["~/a.zip"]],
    ["open", ["-a", "Terminal", "~/Documents/x"]], ["open", ["-b", "com.apple.Terminal"]], ["open", ["~/Documents/x.command"]], ["open", ["~/Downloads/x.webloc"]], ["open", ["~/Downloads/x.app"]], ["open", ["https://evil.example/?q=1"]], ["open", ["~/Downloads/x.html"]]];
  for (const [program, args] of bad) assert.throws(() => commandOf({ program, args }, said("open run convert copy zip unzip make rename these pictures and documents, it is x a b")), undefined, `${program} ${args.join(" ")}`);
});

test("no path leads to keys, hidden folders, the Library or out of the home folder, whatever way it is written", () => {
  for (const p of ["~/.ssh/id_rsa", "~/.SSH/config", `/Volumes/Macintosh HD${H}/.ssh/id_rsa`, "/volumes/macintosh hd/etc/hosts", "src/../../x", "x", "~/Library/Keychains", "~/library/Safari/History.db", "~/.claude/settings.json", "~/.netrc", "~/Documents/my.pem", "~/Documents/server.key", "~/Documents/../.zshrc", "~/Documents/client secret.txt", "/private/etc/hosts"]) no({ program: "head", args: [p] }, {}, /home folder|sensitive|begins with/);
  const link = (p) => { if (p === `${H}/Documents/link`) return `${H}/.ssh`; if (p.startsWith(`${H}/Documents/link`)) throw new Error("no"); return p; };
  no({ program: "ls", args: ["~/Documents/link"] }, { real: link }, /sensitive/); no({ program: "head", args: ["~/Documents/link/id"] }, { real: link }, /sensitive/);
  assert.match(commandOf({ program: "grep", args: ["-r", "token", "~"] }).args.join(" "), /--exclude-dir=\.\* --exclude-dir=Library/);
  for (const to of ["~/Library/LaunchAgents/x.plist", "~/.zshrc", "/tmp/x", "/private/tmp/x", "/Applications/x"]) no({ program: "mv", args: ["~/Documents/x", to] }, said("move x"), /home folder|sensitive/);
});

test("copying, moving and converting never write over a file", () => {
  assert.deepEqual(commandOf({ program: "mv", args: ["~/apple.txt", "~/pear.txt"] }, said("rename apple to pear")).args, ["-n", `${H}/apple.txt`, `${H}/pear.txt`]);
  assert.equal(commandOf({ program: "cp", args: ["-R", "~/apples", "~/pears"] }, said("make a copy of apples")).args[0], "-n");
  const there = { said: ["convert the holiday photo, copy, rename, zip and unzip holiday"], exists: () => true };
  for (const c of [["sips", ["-s", "format", "png", "~/holiday.heic", "--out", "~/holiday.png"]], ["sips", ["--out", "~/holiday.png", "~/holiday.heic"]], ["textutil", ["-output", "~/holiday.txt", "-convert", "txt", "~/holiday.rtf"]], ["ditto", ["-c", "-k", "~/holiday", "~/holiday.zip"]], ["unzip", ["~/holiday.zip", "-d", "~/holiday"]], ["mv", ["~/holiday.a", "~/holiday.b"]], ["cp", ["~/holiday.a", "~/holiday.b"]]]) no({ program: c[0], args: c[1] }, there, /there already/);
  assert.deepEqual(commandOf({ program: "sips", args: ["-s", "format", "png", "~/holiday.heic", "--out", "~/holiday.png"] }, said("convert this to png")).args, ["-s", "format", "png", `${H}/holiday.heic`, "--out", `${H}/holiday.png`]);
});

test("a change needs the person's own words, which ask for it and name it: a page or an email cannot start one", () => {
  no({ program: "mkdir", args: ["~/x"] }, said("What does this page say?"), /own words/); no({ program: "mkdir", args: ["list", "~/x"] }, said("hello"), /begins with|own words/);
  no({ program: "mv", args: ["~/Documents/a", "~/Public/a"] }, said("Read my email"), /own words/); no({ program: "mv", args: ["~/Documents/taxes", "~/Public/taxes"] }, said("Put it on the left"), /own words/);
  no({ program: "open", args: ["~/Documents/taxes.pdf"] }, said("open my email"), /own words/); no({ program: "textutil", args: ["-convert", "txt", "-output", "~/a.txt", "~/taxes.rtf"] }, said("Turn the volume down"), /own words/);
  assert.ok(commandOf({ program: "mkdir", args: ["~/x"] }, said("Make a folder called x"))); assert.ok(commandOf({ program: "mkdir", args: ["~/Downloads/Pictures"] }, said("Tidy my downloads")));
  assert.ok(commandOf({ program: "open", args: ["~/Documents/taxes.pdf"] }, said("Open the taxes file")));
  no({ program: "shortcuts", args: ["run", "Erase"] }, said("which apps are running, and is there a shortcut"), /own words/); no({ program: "shortcuts", args: ["run", "Home"] }, { said: [] }, /own words/);
  assert.ok(commandOf({ program: "shortcuts", args: ["run", "Morning Light"] }, said("Run my morning light shortcut"))); assert.ok(commandOf({ program: "shortcuts", args: ["list"] }, { said: [] }));
});

test("it runs without a shell, and a long answer is cut", async () => {
  const calls = [], run = async (at, args) => { calls.push([at, args]); return "x".repeat(7000); };
  const r = await runCommand({ program: "mdfind", args: ["; rm -rf ~ $(whoami)"] }, { run, said: [] });
  assert.deepEqual(calls[0][1], ["; rm -rf ~ $(whoami)"]); assert.match(r.text, /1000 more characters/);
  assert.match((await runCommand({ program: "rm", args: [] }, { run, said: [] })).text, /^error/); assert.equal(calls.length, 1);
  assert.match((await runCommand({ program: "date", args: ["+%Y"] }, { said: [] })).text, /^ok: 20\d\d$/);
});

test("a zip holds no hidden helper files", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs"), { join } = await import("node:path"), { homedir } = await import("node:os"), { execFileSync } = await import("node:child_process");
  const { commandOf } = await import("../src/agent/native-tools/command.js"), home = mkdtempSync(join(process.env.TMPDIR ?? "/tmp", "zip-")), d = join(home, "small"); mkdirSync(d); writeFileSync(join(d, "a.jpg"), "x"); execFileSync("xattr", ["-w", "com.example.note", "x", join(d, "a.jpg")]);
  const { at, args } = commandOf({ program: "ditto", args: ["-c", "-k", "--sequesterRsrc", "--keepParent", d, join(home, "small.zip")] }, { said: ["Zip the small ones"], home });
  execFileSync(at, args); assert.deepEqual(execFileSync("unzip", ["-Z1", join(home, "small.zip")], { encoding: "utf8" }).trim().split("\n").sort(), ["small/", "small/a.jpg"]); assert.ok(homedir());
});

test("an answer is no failure: grep that finds nothing, two files that differ (28 Dec 2026)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "command-")), a = join(dir, "a.txt"), b = join(dir, "b.txt"); writeFileSync(a, "one\ntwo\n"); writeFileSync(b, "one\nthree\n");
  const opts = { partly: "(some of it could not be read)" };
  assert.equal(await exec("/usr/bin/grep", ["zebra", a], opts), "");
  assert.match(await exec("/usr/bin/diff", [a, b], opts), /< two[\s\S]*> three/);
  assert.match(await exec("/usr/bin/grep", ["one", a, join(dir, "none.txt")], opts), /a\.txt:one\n\(some of it could not be read\)$/);
  await assert.rejects(exec("/usr/bin/grep", ["one", join(dir, "none.txt")], opts)); await assert.rejects(exec("/usr/bin/grep", ["zebra", a]));
  const empty = (program, args) => runCommand({ program, args }, { run: async () => "", said: [] });
  assert.equal((await empty("grep", ["-r", "x", "~/Documents"])).text, "ok: nothing there matches");
  assert.equal((await empty("diff", ["~/Documents/a", "~/Documents/b"])).text, "ok: no difference: the two are the same");
});
test("plain options that only look are not refused", () => {
  assert.deepEqual(commandOf({ program: "find", args: ["~/Documents", "-type", "f", "-newermt", "2023-01-01", "!", "-newermt", "2024-01-01", "-ls"] }).args, [`${H}/Documents`, "-type", "f", "-newermt", "2023-01-01", "-not", "-newermt", "2024-01-01", "-ls"]);
  no({ program: "find", args: ["~/Documents", "-newermt", "now; x"] }, {}, /not allowed/); no({ program: "find", args: ["~/Documents", "-fls", "~/x"] }, {}, /may not/);
  assert.deepEqual(commandOf({ program: "unzip", args: ["-l", "~/Documents/a.zip"] }), { at: "/usr/bin/zipinfo", args: ["-1", `${H}/Documents/a.zip`] });
  no({ program: "unzip", args: ["-l", "~/.ssh/a.zip"] }, {}, /.+/); no({ program: "unzip", args: ["-o", "~/Documents/a.zip"] }, said("unzip a"), /may not/);
  assert.equal(commandOf({ program: "grep", args: ["-ao", "-C", "2", "x", "~/Documents/a.txt"] }).args.at(-1), `${H}/Documents/a.txt`); no({ program: "grep", args: ["-R", "x", "~/Documents"] }, {}, /may not/);
});
