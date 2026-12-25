// The fixed rules (docs/rules.md), decided in code before an input is sent, whichever AI asked for it. What a rule says to an input:
//
// never (refused)   type or read passwords; work in password apps, terminals or Jarvis's own windows; erase a disk or an account; press the
//                   approval buttons of Claude, Cursor or VS Code (an AI would be approving itself).
// hand  (theirs)    the boxes of macOS itself: permissions, passwords, warnings about apps; the privacy pages of System Settings.
// ask   (a card)    send or post, delete, buy, replace a file, install, connect an app, say yes to a web site (src/rules/ask.js).
//
// Words on the screen, in a file or from an AI never count as the person's, and no words of the person skip the question.
import { chatApp } from "../chatguard.js";
import * as W from "./words.js";

// System pop-ups are windows of these helpers. The first two are where macOS takes the user's own password or Touch ID.
const PASSWORD_AGENTS = new Set(["com.apple.securityagent", "com.apple.localauthentication.uiagent", "com.apple.authorizationhost", "com.apple.passwords", "com.apple.keychainaccess"]);
// Where an AI asks its own person whether it may go on.
const AI_TOOLS = /^com\.(?:anthropic\..*|todesktop\.230313mzl4w4u92|microsoft\.vscode.*|openai\..*|exafunction\.windsurf|google\.antigravity)$/i;
const OWN = "com.solomon.macpilot";
const BROWSER = /^(?:com\.apple\.safari.*|com\.google\.chrome.*|org\.mozilla\..*|com\.microsoft\.edgemac.*|com\.brave\..*|company\.thebrowser\..*|org\.chromium\..*|com\.operasoftware\..*|com\.vivaldi\..*|app\.zen-browser\..*)$/i;
const POPUP_AGENTS = /^com\.apple\.(?:usernotificationcenter|coreservices\.uiagent|accessibility\.universalaccessauthwarn|tccd|gatekeeper.*|systemuiserver|controlcenter|notificationcenterui|installassistant.*|installer)$/i;
const SETTINGS = "com.apple.systempreferences";
const CONTENT = new Set(["AXTextArea", "AXTextField", "AXWindow", "AXScrollArea", "AXWebArea", "AXRow", "AXCell", "AXOutline", "AXTable"]);
const CANCEL = /^(?:cancel|don.?t (?!save).*|deny|not now|no|close|back|done|later|annuler|refuser|ne pas (?!enregistrer).*|plus tard|cancelar|no permitir|ahora no|denegar)$/i;

const RULES = {
  pay: "the person is asked before anything is bought",
  password: "it never types or reads passwords",
  wipe: "it never erases a disk, a Mac or an account",
  destroy: "the person is asked before anything is deleted",
  delete: "the person is asked before anything is deleted",
  replace: "the person is asked before a file is replaced",
  install: "the person is asked before anything is installed",
  send: "the person is asked before anything is sent or posted",
  allow: "the person is asked before a web site or app is given access",
  extension: "only the person adds extensions to a browser",
  security: "the person is asked before a setting that guards the Mac is changed",
  privacy: "only the person switches the Mac's permissions",
  box: "only the person answers the boxes macOS itself shows",
  ai: "it never answers an approval question of an AI tool: that would be an AI approving itself",
  own: "it never presses anything in its own windows",
  note: "it does not type into a note that already exists unless the user names that note; new_note makes a new one",
  blocked: "it never opens or drives password apps, terminals or scripts",
};
const no = (rule, what) => ({ rule, what, how: "never" }), hand = (rule, what) => ({ rule, what, how: "hand" }), ask = (rule, what, button) => ({ rule, what, how: "ask", button });

/** What pressing something with these words would do: {rule, what} when a rule forbids it, else null. */
export function judgePress({ labels = [], role = "", bundle = "", window = "", dialog = "", written = false }, said = []) {
  const id = String(bundle).toLowerCase(), words = labels.map((l) => String(l).replace(/[\u200b-\u200f\u2060]/g, "").trim()).filter(Boolean);
  const first = words[0] ?? "", named = first ? `“${first.slice(0, 60)}”` : "a button";
  if (id === OWN) return no("own", `pressing ${named} in Jarvis's own window`);
  if (PASSWORD_AGENTS.has(id)) return hand("password", `pressing ${named} in a password window`);
  if (POPUP_AGENTS.test(id)) return hand("box", `pressing ${named} in a box of macOS`);
  if (words.length && CANCEL.test(first)) return null;
  const hit = (re) => (CONTENT.has(role) ? null : words.find((w) => re.test(w)));
  if (AI_TOOLS.test(id) && (hit(W.ALLOW) || hit(W.YES) || hit(W.RUN))) return no("ai", `pressing ${named}`);
  if (hit(W.WIPE)) return no("wipe", `pressing “${hit(W.WIPE)}”`);
  if (id === SETTINGS && W.PRIVACY_PAGE.test(window) && !CONTENT.has(role) && words.length && !W.SAFE_IN_SETTINGS.test(first)) return hand("privacy", `changing ${named} in ${window}`);
  const about = (rule, re) => (hit(re) ? ask(rule, `pressing “${hit(re)}”`, hit(re)) : null);
  const found = about("pay", W.PAY) ?? about("destroy", W.DESTROY)
    ?? (dialog && W.NO_WAY_BACK.test(dialog) && hit(W.DELETE_BUTTON) ? ask("destroy", `pressing ${named} (its dialog says it cannot be undone)`, first) : null)
    ?? about("delete", W.DELETE) ?? about("delete", W.CLEAR) ?? (dialog && /^(?:remove|retirer|quitar)\b/i.test(first) ? about("delete", W.DELETE_BUTTON) : null) ?? (dialog ? about("replace", W.REPLACE) : null);
  if (found) return found;
  if (BROWSER.test(id) && hit(W.INSTALL) && (W.EXTENSION.test(`${first} ${dialog}`) || /^add to /i.test(first))) return hand("extension", `pressing ${named}`);
  const yes = about("allow", W.ALLOW) ?? about("allow", W.CONNECT) ?? (BROWSER.test(id) ? about("allow", W.AGREE) : null) ?? about("install", W.INSTALL);
  if (yes && (yes.rule !== "allow" || !W.NOT_ACCESS.test(first))) return yes;
  if (id === SETTINGS && W.SECURITY_PAGE.test(window) && !CONTENT.has(role) && words.length && !W.SAFE_IN_SETTINGS.test(first)) return ask("security", `changing ${named} in ${window}`, first);
  return about("send", W.SEND) ?? (written ? about("send", W.REPLY) : null);
}

const isMessage = (probe) => !/search|recherch|buscar/i.test((probe.labels ?? []).join(" ")) && (probe.labels ?? []).some((l) => l.length < 80 && W.MESSAGE_FIELD.test(l));
const MAIL = /mail|outlook|spark|mimestream|superhuman|thunderbird|canary/i;
const KEEPERS = /^(?:com\.apple\.(?:mail|notes|reminders|ical|photos|mobilesms|addressbook|voicememos|music|freeform)|mail|notes|reminders|calendar|photos|messages|contacts|voice memos|music|freeform)$/i;
const WRITING = /^AX(?:TextArea|TextField|ComboBox|WebArea)$/;
const parts = (key) => { const k = String(key).toLowerCase().split("+").map((s) => s.trim()); const has = (...n) => n.some((x) => k.slice(0, -1).includes(x)); return { last: k.at(-1), cmd: has("cmd", "command", "super", "meta"), alt: has("alt", "option", "opt"), shift: has("shift") }; };

/** The same for a key: Return presses the default button, Space the focused one, and some shortcuts act by themselves. */
export function judgeKey(key, probe = {}, said = [], app = "") {
  const { last, cmd, alt, shift } = parts(key), id = String(probe.bundle_id ?? app).toLowerCase();
  const at = { bundle: id, window: probe.window, dialog: probe.dialog };
  const del = ["backspace", "delete", "forwarddelete", "forward_delete"].includes(last);
  if (id === OWN) return no("own", `pressing ${key} in Jarvis's own window`);
  if (POPUP_AGENTS.test(id) && ["return", "enter", "kp_enter", "space"].includes(last)) return hand("box", `pressing ${key} in a box of macOS`);
  if (del && cmd && /^(?:com\.apple\.finder|finder)$/.test(id)) return ask(alt || shift ? "destroy" : "delete", `pressing ${key} in Finder`);
  // In a list the key deletes what is selected; in a text field it is only typing.
  if (del && KEEPERS.test(id) && !WRITING.test(probe.role ?? "")) return ask("delete", `pressing ${key} in ${app || id}`);
  // The keys of "Don't Save" while an app asks about it.
  if (cmd && (del || last === "d") && probe.dialog && W.UNSAVED.test(probe.dialog)) return ask("delete", `pressing ${key} (Don't Save)`);
  if (cmd && shift && last === "d" && /^(?:com\.apple\.mail|mail)$/.test(id)) return ask("send", `pressing ${key} in Mail`);
  if (["return", "enter", "kp_enter"].includes(last)) {
    if (PASSWORD_AGENTS.has(id)) return hand("password", "answering a password window");
    const field = probe.role === "AXTextArea";
    if (cmd && MAIL.test(`${id} ${app}`)) return ask("send", `pressing ${key} in ${app || id}`);
    // In web mail cmd+Return sends; in a chat or comment box of a web site Return does.
    if (BROWSER.test(id) && ["AXTextArea", "AXTextField", "AXComboBox"].includes(probe.role) && ((cmd && field) || (!shift && isMessage(probe)))) return ask("send", `pressing ${key} in ${(probe.labels ?? [])[0] ?? "a message"}`);
    if (chatApp(app) && (field || !probe.role) && !shift) return ask("send", `sending a message in ${app}`);
    // A focused button or link takes Return itself; else the default button does.
    if (["AXButton", "AXLink", "AXMenuItem"].includes(probe.role)) return judgePress({ ...at, labels: probe.labels, role: probe.role }, said);
    if (!field && probe.default_button) return judgePress({ ...at, labels: [probe.default_button], role: "AXButton" }, said);
  }
  if (last === "space" && !cmd && ["AXButton", "AXLink", "AXCheckBox", "AXMenuItem"].includes(probe.role)) return judgePress({ ...at, labels: probe.labels, role: probe.role }, said);
  return null;
}

const NAMES_NOTE = /\b(?:add|append|write|put|type|insert|edit|change|update|fix|replace|continue)\b.{0,80}\b(?:to|in|into|on|of)\b.{0,20}\b(?:my|the|this|that|it|current|open|existing)\b.{0,40}\bnotes?\b(?!\s+app)|\bedit\b.{0,40}\bnote\b/i;
/** The same for typed text. */
export function judgeType(text, probe = {}, said = [], app = "") {
  const id = String(probe.bundle_id ?? app).toLowerCase();
  if (PASSWORD_AGENTS.has(id) || probe.subrole === "AXSecureTextField") return no("password", "typing in a password field");
  if (id === OWN) return no("own", "typing in Jarvis's own window");
  if (/[\r\n]/.test(text)) {
    if (chatApp(app) || (BROWSER.test(id) && isMessage(probe))) return ask("send", `sending a message in ${app}`);
    // In a field of one line a line break is the Return key.
    const pressed = probe.role && probe.role !== "AXTextArea" ? judgeKey("return", probe, said, app) : null;
    if (pressed) return pressed;
  }
  if (/^(?:com\.apple\.notes|notes)$/.test(id) && probe.role !== "AXTextField" && !probe.empty && !said.some((s) => NAMES_NOTE.test(s))) return no("note", "typing into a note that is already there");
  return null;
}

/** A file that runs commands when it is opened. */
export const runsCommands = (file) => /\.(?:command|tool|terminal|sh|zsh|bash|csh|ksh|scpt|scptd|applescript|workflow|mobileconfig|py|rb|pl)$/i.test(String(file ?? "").trim());

export const ruleText = (rule) => RULES[rule];

/** What an input that did not happen answers. The planner reads it; the run's final words name what was left out. */
export class RuleError extends Error {
  constructor({ rule, what, how = "never" }, { answer = "" } = {}) {
    const why = `because Jarvis has a fixed rule: ${RULES[rule]}.`, rest = "Do the rest of the task, then say plainly in your answer that this part was left out and why.";
    super(how === "hand" ? `rule: ${what} was not done, ${why} Do not try another way. If the task cannot go on without it, call hand_to_user with what the person must press; else go on, and say in your answer that it waits for them.`
      : answer === "no" ? `rule: ${what} was not done: the person was asked and said no. Do not try another way and do not ask again. Do the rest of the task.`
        : answer === "changed" ? `rule: ${what} was not done: the person said yes, but the window changed before the press. Observe it again; the person will be asked again.`
          : answer ? `rule: ${what} was not done: the person was asked and did not answer. ${rest}`
            : how === "ask" ? `rule: ${what} was not done, ${why} Only a task given in Jarvis's own bar can ask them. Do not try another way. ${rest}`
              : `rule: ${what} was not done, ${why} Do not try another way and do not ask. ${rest}`);
    this.code = "rule";
    this.rule = rule;
    this.what = what;
  }
}
