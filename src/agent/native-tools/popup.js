// system_popup: reads the questions open now, those of macOS too, and presses a button in one by name, through the same guarded press as
// everything else, so the fixed rules decide (src/rules/): yes when the user's own words ask for it, no always. Password and Touch ID
// windows are never touched. src/agent/popups.js is the rulebook.
import { logPopup } from "../popup-log.js";
import { decide, pressed } from "../popups.js";
import { aboutNotifications } from "../../rules/index.js";
import { HOW, givesAccess } from "../../rules/boxes.js";

const YES = /^(?:allow|always allow|allow once|ok|open|open anyway|continue|yes|accept|agree|autoriser|ouvrir|oui|continuer|permitir|abrir|sí|continuar)/i;
const NO = /^(?:don.?t allow|cancel|deny|not now|no|done|ne pas autoriser|refuser|annuler|non|no permitir|cancelar)/i;

export const wantsPopup = () => true; // a question can appear in any task

export const POPUP_HELP = "Read or answer a pop-up that is open in front of everything (an app asking for a permission, a warning about a downloaded app). " +
  "read says what it asks and its buttons; press presses one by its name, or yes / no. Use it when a result says a pop-up is open, or the user asks to allow or deny one.";
export const POPUP_PROPERTIES = {
  action: { type: "string", enum: ["read", "press"] },
  button: { type: "string", description: "its name, or yes / no" },
  app: { type: "string", description: "To see this app's dialogs too" },
};

const said = (p) => (p.password ? "macOS asks for the user's password or Touch ID: only the user can answer that" : `“${p.text}” Buttons: ${p.buttons.map((b) => `[${b}]`).join(" ")}`);
/** Lines for a tool result: what was closed by itself (`did`), and a box of macOS that waits for the user. "" when there is nothing to say. */
export const popupNote = (popups, did = []) => {
  const out = did.length ? [`Pop-ups closed by themselves: ${did.join("; ")}.`] : [];
  // A password window does not stop work in other apps, and a planner can do nothing about it: not worth a line each time.
  const open = (popups ?? []).filter((p) => !p.password && (p.kind === "system" || (p.kind === "floating" && (p.default || p.cancel)) || decide(p).how === "hand"));
  if (open.length) out.push(`A pop-up is open in front: ${open.map((p) => (decide(p).how === "hand" ? `${said(p)} (only the user may answer this one)` : said(p))).join("; ")}. ${open.some((p) => decide(p).how !== "hand" && !givesAccess(`${p.title} ${p.text}`)) ? HOW : "(system_popup answers it.)"}`);
  return out.length ? `\n${out.join("\n")}` : "";
};

const pick = (buttons, want) => {
  const w = String(want ?? "").trim().toLowerCase().replace(/’/g, "'"), plain = (b) => b.toLowerCase().replace(/’/g, "'");
  if (/^(?:yes|allow|accept|ok)$/.test(w)) return buttons.find((b) => plain(b) === w) ?? buttons.find((b) => YES.test(b) && !NO.test(b));
  if (/^(?:no|deny|cancel|refuse)$/.test(w)) return buttons.find((b) => plain(b) === w) ?? buttons.find((b) => NO.test(b));
  return buttons.find((b) => plain(b) === w) ?? buttons.find((b) => plain(b).startsWith(w) && w.length > 2);
};

// Notifications share their buttons ("Close"): the one meant is named by a word of its text in `app`.
const about = (p, word) => p.kind !== "banner" || !word || p.text.toLowerCase().includes(word.toLowerCase());
const BANNERS = " To press a button of one notification, send press with its button, and a word of its text as app. Close takes it away; a stack has Clear All instead, and Show Details only unfolds it.";

export async function runPopup(args = {}, { rt, agent } = {}) {
  const x = rt?.engine?.x, app = args.app ? String(args.app) : undefined;
  if (typeof x?.popups !== "function") return { text: "error: this executor cannot read pop-ups" };
  // Not being able to look is never "there is none": once more, then said as it is.
  const look = () => x.popups(app, { banners: true, strict: true }), read = () => look().catch(look), theirs = (list) => list.some((p) => p.kind === "banner" && about(p, app));
  let open;
  try { open = await read(); } catch (e) { return { text: `error: the pop-ups could not be read just now (${e.message}). One may be open: try again` }; }
  let opened = false;
  // One that is about to come (an app opened for the first time): looked for until it is there.
  for (const end = Date.now() + Math.min(Number(args.wait_ms) || 0, 8000); args.wait_ms && Date.now() < end && !open.some((p) => !p.password && pick(p.buttons, args.button)); open = await read()) await new Promise((k) => setTimeout(k, 60));
  // A banner goes after some seconds, and stays in Notification Centre: looked for there when the person speaks of a notification.
  if (typeof x.notificationCenter === "function" && aboutNotifications() && !theirs(open) && (opened = await x.notificationCenter(true))) open = await read();
  try { return await answer(args, open, app, { x, rt, agent }); } finally { if (opened) await x.notificationCenter(false); }
}

async function answer(args, open, app, { x, rt, agent }) {
  if (!open.length && args.action === "press") return { text: "error: no pop-up and no notification is open now, so nothing was pressed. If the app in front shows a button of that name, press that one; else tell the user that nothing here has it." };
  if (!open.length) return { text: "ok: no pop-up and no notification is open now, in any app. Do not look for it in other apps, say that it is gone." };
  if (args.action !== "press") return { text: `ok: ${open.map(said).join("; ")}${open.some((p) => p.kind === "banner") ? BANNERS : ""}` };
  const same = open.filter((q) => q.kind === "banner" && about(q, app) && pick(q.buttons, args.button));
  if (same.length > 1 && !open.some((q) => q.kind !== "banner" && pick(q.buttons, args.button))) return { text: `error: ${same.length} notifications have that button: ${same.map(said).join("; ")}. Nothing was pressed.${BANNERS}` };
  const p = open.find((q) => about(q, app) && !q.password && decide(q).how !== "hand" && pick(q.buttons, args.button));
  if (!p) {
    const theirs = open.find((q) => decide(q).how === "hand");
    if (theirs) logPopup(theirs, { ...decide(theirs), result: "left to the person" });
    return { text: theirs ? `error: only the user can answer this one: ${said(theirs)}. Nothing was pressed. If the task needs it, call hand_to_user and say what to press; else go on.` : `error: no open pop-up has a button “${args.button ?? ""}”. ${open.map(said).join("; ")}` };
  }
  const label = pick(p.buttons, args.button);
  agent?.status?.("acting");
  const press = () => x.popupPress(p.app, p, label);
  const how = pressed(await (rt.run ? rt.run(press, { reset: false, app: p.app, label: `Jarvis system_popup ${label}` }) : press()));
  if (p.kind !== "banner") logPopup(p, { ...decide(p), button: label, result: how });
  return { text: how === "closed" ? `ok: pressed “${label}”; the pop-up is closed` : `error: “${label}”: ${how}` };
}
