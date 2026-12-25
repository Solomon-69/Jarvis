// system_popup: the macOS questions that appear on their own (an app asks for the microphone, an app was downloaded from
// the internet) belong to a system helper, not to the app being worked on. This reads the one that is open and presses a
// button in it by name, through the same guarded click as everything else, so the fixed rules decide (src/rules/): yes
// only when the user's own words ask for it, no always. Password and Touch ID windows are never touched.
const YES = /^(?:allow|always allow|allow once|ok|open|open anyway|continue|yes|accept|agree|autoriser|ouvrir|oui|continuer|permitir|abrir|sí|continuar)/i;
const NO = /^(?:don.?t allow|cancel|deny|not now|no|done|ne pas autoriser|refuser|annuler|non|no permitir|cancelar)/i;

export const wantsPopup = () => true; // a question can appear in any task

export const POPUP_HELP = "Read or answer a macOS pop-up that is open in front of everything (an app asking for a permission, a warning about a downloaded app). " +
  "read says what it asks and its buttons; press presses one by its name, or yes / no. Use it when a result says a macOS pop-up is open, or the user asks to allow or deny one.";
export const POPUP_PROPERTIES = {
  action: { type: "string", enum: ["read", "press"], description: "read, or press a button" },
  button: { type: "string", description: "For press: the button's name as read, or yes / no" },
};

const said = (p) => (p.password ? "macOS asks for the user's password or Touch ID: only the user can answer that" : `“${p.text}” Buttons: ${p.buttons.map((b) => `[${b}]`).join(" ")}`);
/** One line for a tool result while a question is open, or "". */
export const popupNote = (popups) => {
  if (!popups?.length) return "";
  const open = popups.find((p) => !p.password);
  // A password window does not stop work in other apps, and a planner can do nothing about it: not worth a line each time.
  if (!open) return "";
  return `\nA macOS pop-up is open in front: ${popups.map(said).join("; ")}. (system_popup answers it, or act on app "${open.app}".)`;
};

const pick = (buttons, want) => {
  const w = String(want ?? "").trim().toLowerCase().replace(/’/g, "'"), plain = (b) => b.toLowerCase().replace(/’/g, "'");
  if (/^(?:yes|allow|accept|ok)$/.test(w)) return buttons.find((b) => plain(b) === w) ?? buttons.find((b) => YES.test(b) && !NO.test(b));
  if (/^(?:no|deny|cancel|refuse)$/.test(w)) return buttons.find((b) => plain(b) === w) ?? buttons.find((b) => NO.test(b));
  return buttons.find((b) => plain(b) === w) ?? buttons.find((b) => plain(b).startsWith(w) && w.length > 2);
};

export async function runPopup(args = {}, { rt, agent } = {}) {
  const x = rt?.engine?.x;
  if (typeof x?.popups !== "function") return { text: "error: this executor cannot read macOS pop-ups" };
  const open = await x.popups();
  if (!open.length) return { text: "ok: no macOS pop-up is open" };
  if (args.action !== "press") return { text: `ok: ${open.map(said).join("; ")}` };
  const p = open.find((q) => !q.password && pick(q.buttons, args.button));
  if (!p) return { text: `error: no open pop-up has a button “${args.button ?? ""}”. ${open.map(said).join("; ")}` };
  const label = pick(p.buttons, args.button);
  const tree = await x.ax(p.app), line = tree.split("\n").find((l) => new RegExp(`^\\s*\\d+ button ${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:,|$)`).test(l));
  if (!line) return { text: `error: “${label}” is no longer there` };
  const index = Number(line.trim().split(" ")[0]);
  // The pointer goes to the button, as for any other click.
  await agent?.onStep?.({ app: p.app, action: "click", label: `element ${index}` });
  const press = () => x.click(p.app, index);
  await (rt.run ? rt.run(press, { reset: false, app: p.app, label: `Cielito system_popup ${label}` }) : press());
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 80));
    if (!(await x.popups()).some((q) => q.app === p.app && q.text === p.text)) return { text: `ok: pressed “${label}”; the pop-up is closed` };
  }
  return { text: `error: pressed “${label}”, but the pop-up is still open; macOS may want the user's own click for it` };
}
