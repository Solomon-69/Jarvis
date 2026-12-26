// The rulebook for pop-ups: what Jarvis does with one by itself. An AI may read a pop-up, but this decides, from facts the helper checked
// (which program, who signed it, whole button names; native PopupWatcher), never from what the box says about itself.
//
//   auto   Jarvis presses it alone: Allow in a question of macOS about Jarvis itself, "Not now" on an offer, OK on a notice with nothing to choose. The program is signed, the task is
//          working in it, nothing is granted, nothing leaves the Mac, and exactly one button fits.
//   hand   only the person: passwords, an AI tool's approval question.
//   leave  part of the task (a Save panel, a choice): the agent goes on with it, under the same rules.
//
// Cookie questions and newsletters are in web pages: src/popups/. Every pop-up is written down once with what was done (popup-log.js).
import { judgePress } from "../rules/judge.js";
import { ownYes, safeButton } from "../rules/boxes.js";
import { isWorkingIn, worksIn } from "../rules/working.js";
import { logPopup } from "./popup-log.js";

const whole = (parts) => new RegExp(`^(?:${parts.join("|")})[\\s.…!]*$`, "iu");
const NOT_NOW = whole(["not now", "maybe later", "later", "remind me later", "skip", "no,? thanks", "no thank you", "plus tard", "pas maintenant", "me le rappeler plus tard", "ignorer", "non,? merci", "ahora no", "más tarde", "no,? gracias"]);
const NOTICE = whole(["ok", "okay", "got it", "close", "dismiss", "done", "d.accord", "compris", "fermer", "terminé", "entendido", "cerrar", "aceptar", "listo"]);
/** An offer, a tip or a request for a rating: a thing nobody asked for. */
const OFFER = /\b(?:updates?|upgrade|new version|what.s new|rate|rating|review|feedback|enjoying|try|trial|premium|\bpro\b|tips?|welcome|tour|notifications?|default browser|sign up|newsletter|discover|introducing|mise à jour|nouveau(?:tés)?|noter|avis|essayer|astuces?|bienvenue|actualización|novedades|valorar|prueba)\b/i;

/** {how, button?, why} for one pop-up as the helper read it. */
export function decide(p) {
  if (p.password) return { how: "hand", why: "a password or Touch ID" };
  const press = (label) => judgePress({ labels: [label], role: "AXButton", bundle: p.app, window: p.title, dialog: p.text });
  const verdicts = (p.buttons ?? []).map((b) => ({ b, hit: press(b) }));
  if (verdicts.some((v) => v.hit?.rule === "ai")) return { how: "hand", why: "an AI tool asks its own person" };
  const own = ownYes(p, isWorkingIn);
  if (own) return { how: "auto", ...own };
  // A notice of macOS itself with one harmless way out (rules/boxes.js): closed at once.
  const safe = p.kind === "system" && p.signer === "apple" ? safeButton(p) : null;
  if (safe) return { how: "auto", ...safe };
  if (p.kind !== "app" || !p.signer) return { how: "leave", why: p.signer ? (p.kind === "system" ? "a box of macOS" : "another app's window") : "nobody signed this program" };
  const no = p.buttons.filter((b) => NOT_NOW.test(b));
  if (no.length === 1 && OFFER.test(`${p.title} ${p.text}`)) return { how: "auto", button: no[0], why: "an offer" };
  if (p.buttons.length === 1 && NOTICE.test(p.buttons[0]) && !press(p.buttons[0])) return { how: "auto", button: p.buttons[0], why: "a notice" };
  return { how: "leave", why: p.kind === "system" ? "a box of macOS" : "part of the task" };
}

const RESULT = { closed: "closed", open: "still open after the press", failed: "still open after the press", changed: "it changed before the press", covered: "something lies over it", unclear: "two buttons have that name", gone: "gone", refused: "refused" };
export const pressed = (r) => RESULT[r?.result] ?? String(r?.result ?? "unknown");

/**
 * The pop-ups open around `app` after a step, those of kind auto closed at once. Answers { open, did }: what is left, and words for
 * the agent about what was closed. `run(fn)` runs a press in the app's own lane.
 */
export async function settlePopups(x, app, { run = (fn) => fn(), log = logPopup } = {}) {
  if (typeof x?.popups !== "function") return { open: [], did: [] };
  if (app) worksIn(app);
  let open = await x.popups(app);
  const did = [];
  for (let n = 0; n < 3; n++) {
    const next = open.map((p) => ({ p, d: decide(p) })).find(({ p, d }) => d.how === "auto" && !did.some((o) => o.id === p.id));
    if (!next || typeof x.popupPress !== "function") break;
    const { p, d } = next;
    let how;
    try { how = pressed(await run(() => x.popupPress(app, p, d.button))); } catch (e) { how = e.message; }
    log(p, { ...d, result: how });
    did.push({ id: p.id, text: `“${(p.text || p.title).slice(0, 80)}”: pressed “${d.button}”, ${how}` });
    open = await x.popups(app);
  }
  for (const p of open) if (p.kind !== "banner" && !did.some((o) => o.id === p.id)) log(p, { ...decide(p), result: "left" });
  return { open, did: did.map((o) => o.text) };
}
