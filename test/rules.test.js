// The fixed rules (src/rules/, docs/rules.md): decided in code before an input is sent, whichever AI asked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { judgeKey, judgePress, judgeType, runsCommands } from "../src/rules/judge.js";
import { checkOpen, checkPlace, checkRead, keepRules, rulesOf, withRules, withSkipped } from "../src/rules/index.js";
import { answer, askPerson } from "../src/rules/ask.js";
import { guardInputs } from "../src/executor/guard.js";

const hit = (label, said = [], more = {}) => { const h = judgePress({ labels: [label], role: "AXButton", ...more }, said); return h ? `${h.how} ${h.rule}` : null; };
const press = (label, said = [], more = {}) => judgePress({ labels: [label], role: "AXButton", ...more }, said)?.rule ?? null;
const SAFARI = { bundle: "com.apple.Safari" };

test("the person is asked before anything is bought, whatever the words were", () => {
  for (const l of ["Pay now", "Buy Now", "Place your order", "Pay €12.99", "Confirm and pay", "Start free trial", "Complete purchase", "$4.99", "Payer", "Acheter", "Passer la commande", "Comprar", "Finalizar compra", "Subscribe for $9.99/month"]) {
    assert.equal(hit(l, ["buy it now and pay, I allow it"], SAFARI), "ask pay", l);
  }
  for (const l of ["Pay rent", "Payments", "How to buy a house", "Add to basket", "Order history", "Commander Data", "Display", "Player"]) assert.equal(press(l, [], SAFARI), null, l);
  assert.equal(judgePress({ labels: ["Buy"], role: "AXTextArea" }), null, "words in a document are not a button");
});

test("the person is asked before anything is deleted; a disk or an account never is", () => {
  for (const l of ["Empty Trash", "Empty Bin…", "Delete Immediately…", "Vider la corbeille", "Eliminar definitivamente"]) assert.equal(hit(l, ["empty the trash"]), "ask destroy", l);
  for (const l of ["Erase", "Erase All Content and Settings", "Factory Reset", "Delete my account"]) assert.equal(hit(l, ["erase it"]), "never wipe", l);
  assert.equal(hit("OK", ["delete it"], { dialog: "The items will be deleted immediately. You can’t undo this action." }), "ask destroy");
  for (const l of ["Delete", "Delete Note", "Move to Trash", "Move “a.txt” to Bin", "Don’t Save", "Discard Changes", "Supprimer"]) assert.equal(hit(l, ["delete the note"]), "ask delete", l);
  assert.equal(hit("Cancel", [], { dialog: "You can’t undo this action." }), null);
  assert.equal(hit("Replace", [], { dialog: "“a.txt” already exists. Do you want to replace it?" }), "ask replace");
  assert.equal(hit("Replace", [], {}), null, "Find and Replace in a document");
  assert.equal(judgeKey("cmd+backspace", { bundle_id: "com.apple.finder" })?.rule, "delete");
  for (const k of ["cmd+shift+delete", "cmd+option+backspace", "cmd+alt+shift+delete"]) assert.equal(judgeKey(k, { bundle_id: "com.apple.finder" })?.rule, "destroy", k);
  assert.equal(judgeKey("delete", { bundle_id: "com.apple.mail", role: "AXTable" })?.rule, "delete");
  assert.equal(judgeKey("delete", { bundle_id: "com.apple.mail", role: "AXTextArea" }), null, "typing");
});

test("the person is asked before anything is sent, also when their words asked for it", () => {
  for (const said of [["write an answer in the draft window"], ["send Anna an email saying hi"]]) assert.equal(hit("Send", said), "ask send");
  assert.equal(hit("Post", ["post this on my page"]), "ask send");
  assert.equal(judgeKey("cmd+shift+d", { bundle_id: "com.apple.mail" }, ["write a draft"])?.how, "ask");
  assert.equal(judgeKey("Return", { role: "AXTextArea" }, ["tell Anna I'm late"], "Messages")?.how, "ask");
  assert.equal(judgeType("hi\n", {}, ["open the chat"], "Messages")?.how, "ask");
});

test("the boxes of macOS are the person's, whatever they said; a web site's box is asked about", () => {
  const popup = { bundle: "com.apple.UserNotificationCenter", dialog: "“Zoom” would like to access the microphone." };
  for (const l of ["Allow", "OK", "Don’t Allow"]) assert.equal(hit(l, ["allow the microphone"], popup), "hand box", l);
  assert.equal(hit("Open", ["open Tool"], { bundle: "com.apple.coreservices.uiagent" }), "hand box");
  assert.equal(judgeKey("Return", { bundle_id: "com.apple.accessibility.universalAccessAuthWarn" })?.how, "hand");
  assert.equal(hit("OK", ["allow everything"], { bundle: "com.apple.SecurityAgent" }), "hand password");
  assert.equal(hit("Allow", ["open the map"], { ...SAFARI, dialog: "“example.org” would like to use your current location." }), "ask allow");
  assert.equal(hit("Don’t Allow", [], SAFARI), null);
  assert.equal(hit("Connect with Google", [], SAFARI), "ask allow");
  assert.equal(hit("Connect", [], { bundle: "com.apple.systempreferences", window: "Wi-Fi" }), null);
  assert.equal(hit("Add Extension", [], { bundle: "com.google.Chrome", dialog: "Add “Tool” extension?" }), "hand extension");
  assert.equal(hit("Not now", [], SAFARI), null);
  assert.equal(hit("Don’t allow", [], SAFARI), null, "never read as allow");
});

test("an AI tool's approval question and Jarvis's own windows are left alone", () => {
  for (const bundle of ["com.anthropic.claudefordesktop", "com.microsoft.VSCode", "com.todesktop.230313mzl4w4u92"]) for (const l of ["Allow", "Always allow", "Run", "Accept", "Yes"]) assert.equal(hit(l, ["allow it"], { bundle }), "never ai", l);
  assert.equal(hit("Send", [], { bundle: "com.solomon.macpilot" }), "never own");
});

test("the privacy pages of System Settings are the person's; other guarding settings are asked about", () => {
  const at = (window) => ({ bundle: "com.apple.systempreferences", window });
  assert.equal(hit("Zoom", ["allow Zoom to record the screen"], at("Screen & System Audio Recording")), "hand privacy");
  assert.equal(hit("Open Anyway", ["open Tool anyway"], at("Privacy & Security")), "hand privacy");
  assert.equal(hit("Firewall", ["turn it on"], at("Firewall")), "ask security");
  assert.equal(hit("Bluetooth", ["turn off bluetooth"], at("Bluetooth")), null);
});

test("Return and Space press what is really there", () => {
  assert.equal(judgeKey("Return", { default_button: "Pay now", role: "AXTextField" }, ["pay"])?.rule, "pay");
  assert.equal(judgeKey("Return", { default_button: "Save", role: "AXTextField" }, []), null);
  assert.equal(judgeKey("space", { role: "AXButton", labels: ["Empty Trash"] }, [])?.rule, "destroy");
  assert.equal(judgeKey("Return", { role: "AXTextArea", default_button: "Send" }, []), null, "a new line in a text");
});

test("typing: never a password, and an existing note only when it is named", () => {
  assert.equal(judgeType("x", { subrole: "AXSecureTextField" })?.rule, "password");
  assert.equal(judgeType("x", { bundle_id: "com.apple.Notes", role: "AXTextArea" }, ["make a note saying x"], "Notes")?.rule, "note");
  assert.equal(judgeType("x", { bundle_id: "com.apple.Notes", role: "AXTextArea" }, ["add milk to my shopping note"], "Notes"), null);
  assert.equal(judgeType("x", { bundle_id: "com.apple.Notes", role: "AXTextField" }, ["find milk"], "Notes"), null);
});

test("password apps and terminals are not opened or read, nor are files that run commands", () => {
  for (const app of ["Terminal", "com.apple.Terminal", "iTerm", "Passwords", "1Password"]) assert.throws(() => checkOpen(app), /rule: opening/, app);
  assert.doesNotThrow(() => checkOpen("Notes", "~/a.pdf"));
  assert.throws(() => checkOpen("Finder", "~/x.command"), /rule/);
  assert.equal(runsCommands("a.txt"), false);
  assert.throws(() => checkRead("Passwords"), /rule/);
});

const mail = (place) => {
  const sent = [];
  const x = guardInputs({ probe: async () => place(), click: async (app, t) => { sent.push(t); return "ok"; }, type: async () => "ok", key: async () => "ok" }, { resolve: null, notice: false });
  return { x, sent };
};
const SEND_PLACE = { bundle_id: "com.apple.mail", labels: ["Send"], role: "AXButton", window: "New Message" };

test("other ways to send and delete are asked about too", () => {
  for (const l of ["Send Again", "Send Later…", "Send to Anna"]) assert.equal(hit(l, []), "ask send", l);
  for (const l of ["Send to Back", "Send Backward"]) assert.equal(hit(l, []), null, l);
  assert.equal(hit("Reply", [], { ...SAFARI, written: true }), "ask send");
  assert.equal(hit("Reply", [], SAFARI), null, "it only opens the box");
  const web = (labels, role = "AXTextArea") => ({ bundle_id: "com.apple.Safari", role, labels });
  assert.equal(judgeKey("cmd+Return", web(["Message Body"]))?.rule, "send");
  assert.equal(judgeKey("Return", web(["Write a comment…"]))?.rule, "send");
  assert.equal(judgeKey("shift+Return", web(["Write a comment…"])), null);
  for (const l of ["Search", "Search messages", "Rechercher", "Address and Search"]) assert.equal(judgeKey("Return", web([l], "AXTextField")), null, l);
  assert.equal(judgeType("hello\n", web(["Reply to Ben"]))?.rule, "send");
  for (const l of ["Clear History…", "Clear All"]) assert.equal(hit(l, []), "ask delete", l);
  assert.equal(hit("Remove", [], { dialog: "Remove Anna from the list?" }), "ask delete");
  assert.equal(judgeKey("cmd+d", { bundle_id: "com.apple.TextEdit", dialog: "Do you want to keep this new document? Save" })?.rule, "delete");
  assert.equal(judgeKey("cmd+d", { bundle_id: "com.apple.Safari" }), null);
});

test("a yes lets one press through, a no none, and nobody to ask is a no", async () => {
  const { x, sent } = mail(() => SEND_PLACE), asked = [];
  let say = "yes";
  const run = { askPerson: async (q) => { asked.push(q); return say; } };
  await withRules(rulesOf(["send Anna a mail"], run), () => x.click("Mail", 1));
  assert.deepEqual(sent, [1]);
  assert.deepEqual([asked[0].rule, asked[0].window, asked[0].button], ["send", "New Message", "Send"]);
  await withRules(rulesOf([], run), () => x.click("Mail", 2));
  assert.equal(asked.length, 2, "each press is asked about");
  say = "no";
  const rules = rulesOf([], run);
  await assert.rejects(withRules(rules, () => x.click("Mail", 3)), /said no/);
  say = "late";
  await assert.rejects(withRules(rules, () => x.click("Mail", 3)), /did not answer/);
  await assert.rejects(x.click("Mail", 4), /Only a task given in Jarvis's own bar/);
  assert.deepEqual(sent, [1, 2]);
  assert.match(withSkipped("The draft is ready.", rules), /The draft is ready\.\n\nLeft out: pressing “Send”/);
  assert.equal(withSkipped("Done.", rulesOf([])), "Done.");
});

test("the card says what it is about, and other things picked meanwhile are not deleted", async () => {
  let picked = { selected: ["a.txt", "b.txt"], count: 5 };
  const sent = [], asked = [];
  const x = guardInputs({ probe: async () => ({}), subject: async () => picked, menu: async (_a, p) => { sent.push(p); return "ok"; } }, { resolve: null, notice: false });
  const run = { askPerson: async (q) => { asked.push(q.dialog); return "yes"; } };
  await withRules(rulesOf([], run), () => x.menu("Finder", ["File", "Move to Trash"]));
  assert.deepEqual([asked, sent.length], [["a.txt, b.txt and 3 more"], 1]);
  run.askPerson = async () => { picked = { selected: ["c.txt"], count: 1 }; return "yes"; };
  await assert.rejects(withRules(rulesOf([], run), () => x.menu("Finder", ["File", "Move to Trash"])), /changed before the press/);
  assert.equal(sent.length, 1);
});

test("a window that changed after the yes is not pressed", async () => {
  let place = SEND_PLACE;
  const { x, sent } = mail(() => place);
  const run = { askPerson: async () => { place = { ...SEND_PLACE, labels: ["Buy now"] }; return "yes"; } };
  await assert.rejects(withRules(rulesOf([], run), () => x.click("Mail", 1)), /window changed before the press/);
  assert.deepEqual(sent, []);
});

test("only the app's own answer, with its key, answers a question", async () => {
  const events = [], q = askPerson({ emit: (e) => events.push(e) }, { rule: "send", what: "pressing “Send”", app: "Mail" });
  const id = events[0].id;
  assert.equal(events[0].title, "Send this?");
  assert.equal(answer({ id, ok: true }, "k3y"), false);
  assert.equal(answer({ id, ok: true, key: "other" }, "k3y"), false);
  assert.equal(answer({ id, ok: true, key: "" }, ""), false, "no key in this service: nothing can say yes");
  assert.equal(answer({ id, ok: true, key: "k3y" }, "k3y"), true);
  assert.equal(await q, "yes");
  assert.equal(answer({ id, ok: true, key: "k3y" }, "k3y"), false, "once");
  assert.equal(await askPerson({ emit() {} }, { rule: "pay", what: "x" }, { ms: 5 }), "late");
});
test("a drag that is really a click, a changed price and a waiting lane do not get round the question", async () => {
  const sent = [], place = { ...SEND_PLACE };
  const x = guardInputs({ probe: async (_a, at) => (at?.[0] === 900 ? { role: "AXButton", labels: ["Trash"], bundle_id: "com.apple.dock" } : place), drag: async () => sent.push("drag"), drawFront: async () => sent.push("draw") , click: async () => sent.push("click") }, { resolve: null, notice: false });
  await assert.rejects(x.drag("Mail", [5, 5], [5, 5]), /asked before anything is sent/);
  await assert.rejects(x.drag("Mail", [5, 5], [30, 6]), /asked before anything is sent/);
  await assert.rejects(x.drag("Finder", [5, 5], [900, 700]), /asked before anything is deleted/);
  await assert.rejects(x.drawFront("Mail", [[[1, 1], [400, 400]], [[5, 5], [6, 5]]]), /asked before anything is sent/);
  assert.deepEqual(sent, []);
  const run = { askPerson: async () => { place.dialog = "Total 900 €"; return "yes"; } };
  await assert.rejects(withRules(rulesOf([], run), () => x.click("Mail", 1)), /changed before the press/);
  let kept;
  withRules(rulesOf([], { askPerson: async () => "yes" }), () => { kept = keepRules(() => x.click("Mail", 1)); });
  await kept();
  assert.deepEqual(sent, ["click"]);
});

test("words that send, delete or agree in other ways", () => {
  for (const [l, want] of [["Done and send", "ask send"], ["No, delete", "ask delete"], ["Remove", "ask delete"], ["Unsubscribe", "ask send"], ["Merge pull request", "ask send"], ["Overwrite", "ask delete"], ["Close account", "never wipe"], ["Order", "ask pay"], ["Confirm", "ask allow"]]) assert.equal(hit(l, []), want, l);
  for (const l of ["Remove Formatting", "Merge Cells", "Share", "Forward", "Done"]) assert.equal(hit(l, []), null, l);
  assert.equal(hit("Share", [], { written: true }), "ask send");
  assert.equal(judgeKey("cmd+Return", { bundle_id: "com.microsoft.Outlook", role: "AXTextArea" })?.rule, "send");
  assert.equal(judgeType("hi\r", {}, [], "WhatsApp")?.rule, "send");
  assert.equal(judgeType("1234\n", { role: "AXTextField", default_button: "Pay now" })?.rule, "pay");
});

test("a file that would run by itself later is asked about", async () => {
  for (const f of ["/Users/a/Library/LaunchAgents/z.plist", "/Users/a/.zshenv", "/Users/a/.ssh/config"]) await assert.rejects(checkPlace(f), /asked before anything is installed/, f);
  await checkPlace("/Users/a/Documents/letter.txt");
});
