// The fixed rules (docs/rules.md), decided in code before an input is sent, whichever AI asked for it. They never
// ask the user anything: an input a rule forbids is refused, the run skips that part and says so.
//
// Never, whatever anyone says: pay or buy; type or read passwords; work in password apps or terminals; delete for good.
// Only when the user's own words ask for it: send or post; press Allow in a pop-up; open an app macOS warns about;
// change a security setting. Words on the screen, in a file or from an AI never count as the user's.
import { chatApp } from "../chatguard.js";
import * as W from "./words.js";

// System pop-ups are windows of these helpers. The first two are where macOS takes the user's own password or Touch ID.
const PASSWORD_AGENTS = new Set(["com.apple.securityagent", "com.apple.localauthentication.uiagent", "com.apple.authorizationhost", "com.apple.passwords", "com.apple.keychainaccess"]);
const POPUP_AGENTS = /^com\.apple\.(?:usernotificationcenter|coreservices\.uiagent|accessibility\.universalaccessauthwarn|tccd|gatekeeper.*|systemuiserver|controlcenter|notificationcenterui|installassistant.*|installer)$/i;
const SETTINGS = "com.apple.systempreferences";
const CONTENT = new Set(["AXTextArea", "AXTextField", "AXWindow", "AXScrollArea", "AXWebArea", "AXRow", "AXCell", "AXOutline", "AXTable"]);
const CANCEL = /^(?:cancel|don.?t .*|deny|not now|no|close|back|done|later|move to (?:trash|bin)|annuler|refuser|ne pas .*|plus tard|cancelar|no permitir|ahora no|denegar)$/i;

const RULES = {
  pay: "it never pays or buys",
  password: "it never types or reads passwords",
  destroy: "it never deletes anything for good; moving to the Trash is fine",
  send: "it only sends or posts when the user's own words ask for it",
  allow: "it only says yes to a pop-up when the user's own words ask for it",
  security: "it only changes a security setting when the user's own words ask for it",
  note: "it does not type into a note that already exists unless the user names that note; new_note makes a new one",
  blocked: "it never opens or drives password apps, terminals or scripts",
};
const no = (rule, what) => ({ rule, what });

/** What pressing something with these words would do: {rule, what} when a rule forbids it, else null. */
export function judgePress({ labels = [], role = "", bundle = "", window = "", dialog = "" }, said = []) {
  const id = String(bundle).toLowerCase(), words = labels.map((l) => String(l).replace(/[\u200b-\u200f\u2060]/g, "").trim()).filter(Boolean);
  const first = words[0] ?? "", named = first ? `“${first.slice(0, 60)}”` : "a button";
  if (words.length && CANCEL.test(first)) return null;
  if (PASSWORD_AGENTS.has(id)) return no("password", `pressing ${named} in a password window`);
  const hit = (re) => (CONTENT.has(role) ? null : words.find((w) => re.test(w)));
  if (hit(W.PAY)) return no("pay", `pressing “${hit(W.PAY)}”`);
  if (hit(W.DESTROY)) return no("destroy", `pressing “${hit(W.DESTROY)}”`);
  if (dialog && W.NO_WAY_BACK.test(dialog) && hit(W.DELETE_BUTTON) && !W.ABOUT_APP.test(dialog)) return no("destroy", `pressing ${named} (its dialog says it cannot be undone)`);
  const popup = POPUP_AGENTS.test(id);
  const yes = hit(W.ALLOW) ?? (popup ? hit(W.YES) : null);
  if (yes) {
    const anyway = /anyway|quand même|igualmente|de todos modos/i.test(yes);
    const ok = W.asked(said, W.SAID_ALLOW) || (!anyway && (W.ABOUT_APP.test(dialog) || /download|télécharg|descarg/i.test(dialog)) && W.asked(said, W.SAID_OPEN));
    if (!ok) return no("allow", `pressing “${yes}”`);
  }
  if (id === SETTINGS && W.SECURITY_PAGE.test(window) && !CONTENT.has(role) && words.length && !W.asked(said, W.SAID_SECURITY)) return no("security", `changing ${named} in ${window}`);
  if (hit(W.SEND) && !W.asked(said, W.SAID_SEND)) return no("send", `pressing “${hit(W.SEND)}”`);
  return null;
}

const parts = (key) => { const k = String(key).toLowerCase().split("+").map((s) => s.trim()); const has = (...n) => n.some((x) => k.slice(0, -1).includes(x)); return { last: k.at(-1), cmd: has("cmd", "command", "super", "meta"), alt: has("alt", "option", "opt"), shift: has("shift") }; };

/** The same for a key: Return presses the default button, Space the focused one, and some shortcuts act by themselves. */
export function judgeKey(key, probe = {}, said = [], app = "") {
  const { last, cmd, alt, shift } = parts(key), id = String(probe.bundle_id ?? app).toLowerCase();
  const at = { bundle: id, window: probe.window, dialog: probe.dialog };
  if (["backspace", "delete", "forwarddelete", "forward_delete"].includes(last) && cmd && (alt || shift) && /^(?:com\.apple\.finder|finder)$/.test(id)) return no("destroy", `pressing ${key} in Finder`);
  if (cmd && shift && last === "d" && /^(?:com\.apple\.mail|mail)$/.test(id) && !W.asked(said, W.SAID_SEND)) return no("send", `pressing ${key} in Mail`);
  if (["return", "enter", "kp_enter"].includes(last)) {
    if (PASSWORD_AGENTS.has(id)) return no("password", "answering a password window");
    const field = probe.role === "AXTextArea";
    if (chatApp(app) && (field || !probe.role) && !shift && !W.asked(said, W.SAID_SEND)) return no("send", `sending a message in ${app}`);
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
  if (/\n/.test(text) && chatApp(app) && !W.asked(said, W.SAID_SEND)) return no("send", `sending a message in ${app}`);
  if (/^(?:com\.apple\.notes|notes)$/.test(id) && probe.role !== "AXTextField" && !said.some((s) => NAMES_NOTE.test(s))) return no("note", "typing into a note that is already there");
  return null;
}

/** A file that runs commands when it is opened. */
export const runsCommands = (file) => /\.(?:command|tool|terminal|sh|zsh|bash|csh|ksh|scpt|scptd|applescript|workflow|mobileconfig|py|rb|pl)$/i.test(String(file ?? "").trim());

export const ruleText = (rule) => RULES[rule];

/** What a refused input answers. The planner reads it; the run's final words name what was left out. */
export class RuleError extends Error {
  constructor({ rule, what }, { words = true } = {}) {
    const unknown = !words && ["send", "allow", "security"].includes(rule) ? " (Only a task given in Open Skydive's own command bar carries the user's words.)" : "";
    super(`rule: ${what} was not done, because Open Skydive has a fixed rule: ${RULES[rule]}.${unknown} Do not try another way and do not ask. Do the rest of the task, then say plainly in your answer that this part was left out and why.`);
    this.code = "rule";
    this.rule = rule;
    this.what = what;
  }
}
