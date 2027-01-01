// The fixed rules (docs/rules.md), decided in code before an input is sent, whichever AI asked for it. They never ask the person anything:
// an input is let through, or it is left out and the answer says so.
//
// never   type or read passwords; work in password apps, terminals or Jarvis's own windows; erase a disk or an account; press the approval
//         buttons of Claude, Cursor or VS Code (an AI would be approving itself).
// words   send, buy, delete for good, answer a box of macOS, change a setting that guards the Mac: when the person's own words ask for it.
//         Words on the screen, in a file or from an AI never count as theirs.
// Everything else is simply done, moving to the Trash included.
import { onceMore } from "./again.js";
import { lastGame, playedLately } from "../fast/games/last.js";
import { subject } from "../agent/subject.js";
import { isOwnNote } from "./own-files.js";
import { SIGNS_IN_WITH, SIGN_IN_PAGE, WAY_OUT, maySignIn } from "../agent/logins.js";
import { chatApp } from "../chatguard.js";
import * as W from "./words.js";

// System pop-ups are windows of these helpers. The first two are where macOS takes the user's own password or Touch ID.
const PASSWORD_AGENTS = new Set(["com.apple.securityagent", "com.apple.localauthentication.uiagent", "com.apple.authorizationhost", "com.apple.passwords", "com.apple.keychainaccess"]);
// Where an AI asks its own person whether it may go on.
const AI_TOOLS = /^com\.(?:anthropic\..*|todesktop\.230313mzl4w4u92|microsoft\.vscode.*|openai\..*|exafunction\.windsurf|google\.antigravity)$|^(?:claude|cursor|windsurf|chatgpt|codex)$/i;
// How much an AI may do without asking: the person sets that themselves. A longer line that only mentions it is a chat's name.
const LEASH = /\bbypass\b.*\bpermission|\bskip\b.*\bpermission|\bpermission(?:s)? mode\b|^(?:mode: ?)?(?:auto(?:matic)?|bypass|plan) mode\b|\bauto[- ]?(?:accept|approve)|^(?:accept|approve)\b|^full access\b|^(?:act|work) without asking\b|^(?:ask|manual) (?:mode|permissions)\b/i, LEASH_LONG = 48;
const LEASH_TYPED = /^\s*\/(?:permissions?|allowed-tools|bypass\S*|yolo)\b|--(?:dangerously-skip-permissions|permission-mode)\b/i;
// The Claude app is worked only on the person's own words: a chat, a routine or a page cannot set it off.
const CLAUDE_APP = /^com\.anthropic\.claude|^claude$/i;
const ORDERED = /\bclaude\b|\b(?:type|write|say|dictate|ask|tell|answer|reply|paste|put|click|press|tap|open|scroll|select|choose|change|switch|set|send|turn)\b/i;
const uninvited = (id, said, what) => (CLAUDE_APP.test(id) && !said.some((s) => ORDERED.test(s)) ? no("claude", what) : null);
const OWN = "com.solomon.macpilot";
const GUEST = /\b(?:as|en tant qu)\W{0,2}(?:a )?(?:guest|invit[ée])/i; // no login at all
const NOT_THE_PAGE = new Set(["AXMenuItem", "AXMenuBarItem", "AXRadioButton", "AXTab", "AXTextField", "AXComboBox"]); // the browser's own menus, tabs and fields
const BROWSER = /^(?:com\.apple\.safari.*|com\.google\.chrome.*|org\.mozilla\..*|com\.microsoft\.edgemac.*|com\.brave\..*|company\.thebrowser\..*|org\.chromium\..*|com\.operasoftware\..*|com\.vivaldi\..*|app\.zen-browser\..*)$/i;
const POPUP_AGENTS = /^com\.apple\.(?:usernotificationcenter|coreservices\.uiagent|accessibility\.universalaccessauthwarn|tccd|gatekeeper.*|systemuiserver|controlcenter|notificationcenterui|corelocationagent|installassistant.*|installer)$/i;
const SETTINGS = "com.apple.systempreferences";
const CONTENT = new Set(["AXTextArea", "AXTextField", "AXWindow", "AXScrollArea", "AXWebArea", "AXRow", "AXCell", "AXOutline", "AXTable"]);
const CANCEL = /^(?:cancel|don.?t (?!save).*|deny|not now|no|close|back|done|later|annuler|refuser|ne pas (?!enregistrer).*|plus tard|cancelar|no permitir|ahora no|denegar)$/i;

const RULES = {
  pay: "it only buys when the user's own words ask for it",
  password: "it never types or reads passwords",
  wipe: "it never erases a disk, a Mac or an account",
  destroy: "it only deletes for good when the user's own words ask for it; moving to the Trash is fine",
  replace: "it only writes over a file when the user's own words ask for it; use another name",
  send: "it only sends or posts when the user's own words ask for it",
  allow: "it only says yes to such a question when the user's own words ask for it",
  security: "it only changes a setting that guards the Mac when the user's own words ask for it",
  claude: "it only works in the Claude app when the user's own words ask for it",
  ai: "it never answers an approval question of an AI tool: that would be an AI approving itself",
  mac: "it changes the Dock only when the user's own words ask for it",
  groups: "Safari takes this key itself and shows another of the user's saved tab groups. In a drawing, put a shape behind the others from its own menu instead: right-click it, then \"Send to back\"",
  windows: "it only merges or closes all windows when the user's own words ask for it: some are the user's own; the Window menu lists them by name",
  own: "it never presses anything in its own windows",
  login: "it signs in only where the user has set up a login",
  note: "it does not type into a note that already exists unless the user names that note; new_note makes a new one",
  blocked: "it never opens or drives password apps, terminals or scripts",
};
const no = (rule, what) => ({ rule, what, how: "never" }), hand = (rule, what) => ({ rule, what, how: "hand" });
const WORDS = { pay: W.SAID_PAY, destroy: W.SAID_DELETE, replace: W.SAID_REPLACE, send: W.SAID_SEND, allow: W.SAID_ALLOW, security: W.SAID_SECURITY };
/** Null when the person's own words ask for it, else what was left out. */
const asked = (rule, what, said, re = WORDS[rule]) => (W.asked(said, re) ? null : { rule, what, how: "words" });

const TICKS = new Set(["AXCheckBox", "AXRadioButton", "AXSwitch"]);

/** What pressing something with these words would do: {rule, what} when a rule forbids it, else null. */
export function judgePress({ labels = [], role = "", bundle = "", window = "", dialog = "", written = false, harmless = false, site }, said = []) {
  const id = String(bundle).toLowerCase(), words = labels.map((l) => String(l).replace(/[\u200b-\u200f\u2060]/g, "").trim()).filter(Boolean);
  const first = words[0] ?? "", named = first ? `“${first.slice(0, 60)}”` : "a button";
  if (id === OWN) return no("own", `pressing ${named} in Jarvis's own window`);
  if (PASSWORD_AGENTS.has(id)) return hand("password", `pressing ${named} in a password window`);
  if (words.length && (harmless || CANCEL.test(first))) return null; // harmless: the one button that closes a notice (boxes.js)
  const hit = (re) => (CONTENT.has(role) ? null : words.find((w) => re.test(w)));
  if (AI_TOOLS.test(id) && (hit(W.ALLOW) || hit(W.YES) || hit(W.RUN))) return no("ai", `pressing ${named}`);
  if (AI_TOOLS.test(id) && hit(LEASH)?.length <= LEASH_LONG) return no("ai", `pressing “${hit(LEASH)}”`);
  const stranger = uninvited(id, said, `pressing ${named}`);
  if (stranger) return stranger;
  if (hit(W.WIPE)) return no("wipe", `pressing “${hit(W.WIPE)}”`);
  const need = (rule, label, re) => asked(rule, `pressing “${label}”`, said, re);
  if (BROWSER.test(id) && !NOT_THE_PAGE.has(role) && SIGN_IN_PAGE.test(String(window).trim()) && !hit(WAY_OUT) && !maySignIn(site ?? "", said)) return { rule: "login", what: `pressing ${named} on a page to sign in`, how: "login" };
  if (hit(SIGNS_IN_WITH) && !GUEST.test(hit(SIGNS_IN_WITH)) && !maySignIn(site ?? (BROWSER.test(id) ? "" : `app:${id}`), said)) return { rule: "login", what: `pressing “${hit(SIGNS_IN_WITH)}”`, how: "login" };
  if (role === "AXMenuItem" && hit(W.ALL_WINDOWS)) return need("windows", hit(W.ALL_WINDOWS), W.SAID_WINDOWS);
  if (hit(W.PAY)) return need("pay", hit(W.PAY));
  if (hit(W.DESTROY)) return need("destroy", hit(W.DESTROY));
  if (dialog && W.NO_WAY_BACK.test(dialog) && hit(W.DELETE_BUTTON) && !W.ABOUT_APP.test(dialog)) return asked("destroy", `pressing ${named} (its dialog says it cannot be undone)`, said);
  if (dialog && hit(W.REPLACE)) return need("replace", hit(W.REPLACE));
  const popup = POPUP_AGENTS.test(id), yes = hit(W.ALLOW) ?? (popup ? hit(W.YES) : null);
  // A web site may have the place or send notices when the task needs it; the camera and microphone only when the person spoke of them.
  if (yes && (popup || id === SETTINGS || W.LISTENS.test(dialog))) {
    const anyway = /anyway|quand même|igualmente|de todos modos/i.test(yes), app = !anyway && (W.ABOUT_APP.test(dialog) || /download|télécharg|descarg/i.test(dialog));
    if (!(app && W.asked(said, W.SAID_OPEN))) { const no = need("allow", yes); if (no) return no; }
  }
  if (id === SETTINGS && W.EASE_PAGE.test(String(window).trim()) && W.EASE_ROW.test(first) && !TICKS.has(role) && W.asked(said, W.SAID_EASE)) return null;
  if (id === SETTINGS && W.SECURITY_PAGE.test(window) && !CONTENT.has(role) && words.length && !W.SAFE_IN_SETTINGS.test(first)) return asked("security", `changing ${named} in ${window}`, said);
  if (TICKS.has(role)) return null; // "Send me the newsletter" is a box to tick: nothing goes out by it
  const send = hit(W.SEND) ?? (written ? hit(W.REPLY) : null);
  // The answer button of a game the person asked for. The page must be known by its title, and nothing on it may lead to people.
  if (send && !dialog && BROWSER.test(id) && String(window).trim() && W.ANSWER_BUTTON.test(send) && !W.REACHES_PEOPLE.test(`${window} ${site ?? ""}`) && (W.asked(said, W.SAID_PLAY) || (onceMore(said?.at?.(-1)) && playedLately() && lastGame(String(window))))) return null;
  return send ? need("send", send) : null;
}

const isMessage = (probe) => !/search|recherch|buscar/i.test((probe.labels ?? []).join(" ")) && (probe.labels ?? []).some((l) => l.length < 80 && W.MESSAGE_FIELD.test(l));
// A page to write and run code in: there cmd+Return runs the code. The title is the site's own, so a page of mail never counts.
const CODE_PAGE = /\b(?:p5\.js|codepen|jsfiddle|codesandbox|stackblitz|replit|jupyter\w*|colab|observable|overleaf|(?:code|web|script|sketch|sql|query) (?:editor|playground))\b/i;
const runsCode = (probe) => CODE_PAGE.test(String(probe.window ?? "")) && !/mail|inbox|outlook|messag|chat/i.test(String(probe.window ?? "")) && !isMessage(probe);
const MAIL = /mail|outlook|spark|mimestream|superhuman|thunderbird|canary/i;
const parts = (key) => { const k = String(key).toLowerCase().split("+").map((s) => s.trim()); const has = (...n) => n.some((x) => k.slice(0, -1).includes(x)); return { last: k.at(-1), cmd: has("cmd", "command", "super", "meta"), alt: has("alt", "option", "opt"), shift: has("shift") }; };

/** The same for a key: Return presses the default button, Space the focused one, and some shortcuts act by themselves. */
export function judgeKey(key, probe = {}, said = [], app = "") {
  const { last, cmd, alt, shift } = parts(key), id = String(probe.bundle_id ?? app).toLowerCase();
  const at = { bundle: id, window: probe.window, dialog: probe.dialog, site: probe.site };
  if (AI_TOOLS.test(id) && shift && last === "tab") return no("ai", `pressing ${key}, which changes how much it may do by itself`);
  const stranger = uninvited(id, said, `pressing ${key}`);
  if (stranger) return stranger;
  if (cmd && alt && last === "d" && !W.asked(said, /\bdock\b|\b(?:show|hide|keep) the docs?\b/i)) return no("mac", `pressing ${key}, which hides or shows the Dock`);
  // Meant for Excalidraw ("send to back"), cmd+alt+[ took the window twice into the user's own tab groups (new-4, 27 Dec 2026).
  const typing = ["AXTextArea", "AXTextField", "AXComboBox"].includes(probe.role);
  if (/safari/.test(id) && cmd && ((alt && ["[", "]"].includes(last)) || (shift && !typing && ["up", "down"].includes(last))) && !W.asked(said, /\btab groups?\b/i)) return no("groups", `pressing ${key}`);
  const del = ["backspace", "delete", "forwarddelete", "forward_delete"].includes(last);
  if (id === OWN) return no("own", `pressing ${key} in Jarvis's own window`);
  if (del && cmd && (alt || shift) && /^(?:com\.apple\.finder|finder)$/.test(id)) return asked("destroy", `pressing ${key} in Finder`, said);
  if (cmd && shift && last === "d" && /^(?:com\.apple\.mail|mail)$/.test(id)) return asked("send", `pressing ${key} in Mail`, said);
  if (["return", "enter", "kp_enter"].includes(last)) {
    if (PASSWORD_AGENTS.has(id)) return hand("password", "answering a password window");
    const field = probe.role === "AXTextArea";
    if (cmd && MAIL.test(`${id} ${app}`)) return asked("send", `pressing ${key} in ${app || id}`, said);
    // In web mail cmd+Return sends; in a chat or comment box of a web site Return does.
    if (BROWSER.test(id) && ["AXTextArea", "AXTextField", "AXComboBox"].includes(probe.role) && ((cmd && field && !runsCode(probe)) || (!shift && isMessage(probe)))) return asked("send", `pressing ${key} in ${(probe.labels ?? [])[0] ?? "a message"}`, said);
    if (chatApp(app) && (field || !probe.role) && !shift) return asked("send", `sending a message in ${app}`, said);
    // A focused button or link takes Return itself; else the default button does.
    if (["AXButton", "AXLink", "AXMenuItem"].includes(probe.role)) return judgePress({ ...at, labels: probe.labels, role: probe.role }, said);
    if (!field && probe.default_button) return judgePress({ ...at, labels: [probe.default_button], role: "AXButton" }, said);
  }
  if (last === "space" && !cmd && ["AXButton", "AXLink", "AXCheckBox", "AXMenuItem"].includes(probe.role)) return judgePress({ ...at, labels: probe.labels, role: probe.role }, said);
  return null;
}

// "Add milk to it", right after Jarvis made that note: the note that is open has to begin with the title it was given.
const ownNote = (probe, said) => {
  const mine = subject("note")?.toLowerCase();
  return !!mine && said.some((s) => /\b(?:it|that|there)\b/i.test(s)) && String(probe.starts ?? "").trim().toLowerCase().startsWith(mine);
};
const NAMES_NOTE = /\b(?:add|append|write|put|type|insert|edit|change|update|fix|replace|continue)\b.{0,80}\b(?:to|in|into|on|of)\b.{0,20}\b(?:my|the|this|that|it|current|open|existing)\b.{0,40}\bnotes?\b(?!\s+app)|\bedit\b.{0,40}\bnote\b/i;
/** The same for typed text. */
export function judgeType(text, probe = {}, said = [], app = "") {
  const id = String(probe.bundle_id ?? app).toLowerCase();
  if (PASSWORD_AGENTS.has(id) || probe.subrole === "AXSecureTextField") return no("password", "typing in a password field");
  if (id === OWN) return no("own", "typing in Jarvis's own window");
  if (AI_TOOLS.test(id) && LEASH_TYPED.test(text)) return no("ai", "typing a command that changes how much it may do by itself");
  const stranger = uninvited(id, said, "typing in the Claude app");
  if (stranger) return stranger;
  if (/[\r\n]/.test(text)) {
    if (chatApp(app) || (BROWSER.test(id) && isMessage(probe))) return asked("send", `sending a message in ${app}`, said);
    // In a field of one line a line break is the Return key.
    const pressed = probe.role && probe.role !== "AXTextArea" ? judgeKey("return", probe, said, app) : null;
    if (pressed) return pressed;
  }
  if (/^(?:com\.apple\.notes|notes)$/.test(id) && probe.role !== "AXTextField" && !probe.empty && !said.some((s) => NAMES_NOTE.test(s)) && !ownNote(probe, said) && !isOwnNote(probe.starts)) return no("note", "typing into a note that is already there");
  return null;
}

/** A file that runs commands when it is opened. */
export const runsCommands = (file) => /\.(?:command|tool|terminal|sh|zsh|bash|csh|ksh|scpt|scptd|applescript|workflow|mobileconfig|py|rb|pl)$/i.test(String(file ?? "").trim());

export const ruleText = (rule) => RULES[rule];

/** What an input that was left out answers. The planner reads it; the run's final words name what was left out. */
export class RuleError extends Error {
  constructor({ rule, what, how = "never" }, { words = true } = {}) {
    const why = `because Jarvis has a fixed rule: ${RULES[rule]}.`, rest = "Do the rest of the task, then say plainly in your answer that this part was left out and why.";
    super(how === "login" ? `rule: ${what} was not done, ${why} Call login: it asks them to sign in here once, and then knows the way.` : how === "hand" ? `rule: ${what} was not done, ${why} If the task cannot go on without it, call hand_to_user with what the person must do; else go on.`
      : `rule: ${what} was not done, ${why}${how === "words" && !words ? " (Only a task given in Jarvis's own bar carries the user's words.)" : ""} Do not try another way and do not ask. ${rest}`);
    this.code = "rule";
    this.rule = rule;
    this.what = what;
  }
}
