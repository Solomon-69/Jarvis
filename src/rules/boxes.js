// The boxes of macOS that Jarvis closes by itself (founder 2026-12-25; docs/pop-ups.md): one harmless button that ends a notice, an app that
// crashed, a disk nobody can read, an app that must be updated. A question about access is not one of them: judge.js decides that from the
// person's own words. Matched by the words of the box, English, French and Spanish; anything else is left to the agent.
const whole = (parts) => new RegExp(`^(?:${parts.join("|")})[\\s.…!]*$`, "iu");

const ACCESS = /would like to|\bwants (?:to (?:access|control|use|record|make changes|find)|access)|allow .{1,80} to |is requesting|access(?:ory|ories)?\b.{0,40}\bconnect|connect .{0,40}accessor|\bpair(?:ing)?\b|control this computer|bypass|(?:souhaite|voudrait|veut|demande) |autoriser|jumel|(?:quiere|desea|solicita|le gustaría) |permitir|enlazar/i;
const UNCHECKED = /downloaded from|from the internet|not opened|not verified|could not verify|malware|unidentified developer|are you sure you want to open|téléchargé|développeur|ne peut pas être ouvert|descargad|desarrollador|no se puede abrir/i;

const SAFE = [
  [/\bquit unexpectedly\b|quitté de manière imprévue|se cerró inesperadamente/i, /^(?:ignore|ignorer|ignorar)$/i, "an app crashed"],
  [/not readable by this computer|n.est pas lisible par cet ordinateur|no se puede leer en este/i, /^(?:ignore|ignorer|ignorar)$/i, "a disk nobody can read"],
  [/default web browser|navigateur (?:web )?par défaut|navegador (?:web )?(?:predeterminado|por omisión)/i, /^(?:keep|conserver|garder|mantener|conservar)\b/i, "the browser stays as it is"],
];
const NOTICE = whole(["ok", "okay", "got it", "close", "dismiss", "d.accord", "compris", "fermer", "entendido", "cerrar", "aceptar"]);

/** Does a yes in this box give access away, or open an app nobody checked? */
export const givesAccess = (text) => ACCESS.test(text) || UNCHECKED.test(text);

/** The one button that closes a box of macOS and changes nothing, {button, why}, or null. */
export function safeButton({ title = "", text = "", buttons = [] }) {
  const words = `${title} ${text}`;
  if (givesAccess(words)) return null;
  for (const [says, press, why] of SAFE) if (says.test(words)) { const b = buttons.filter((x) => press.test(x.trim())); if (b.length === 1) return { button: b[0], why }; }
  return buttons.length === 1 && NOTICE.test(buttons[0].trim()) ? { button: buttons[0], why: "a notice" } : null;
}

const OWN = "com.solomon.macpilot";
const MAY = whole(["allow", "always allow", "allow for one month", "allow full access", "autoriser l.accès complet", "permitir acceso total", "allow while using(?: the)? app", "ok", "autoriser", "toujours autoriser", "permitir", "permitir siempre"]);
/** What macOS asks for an app: to see, hear, read or work in something. */
const ASKS = /would like to|\bwants (?:access )?to\b|is requesting to|souhaite|voudrait|demande|(?:quiere|desea|solicita)\b/i;
/** The same question put to the person: "Allow “Jarvis” to add events to your calendar?" Answered by itself only for Jarvis (founder 2026-12-26). */
const ALLOWS = /^(?:(?:allow|autoriser|accorder à)\s+[“"«„]|¿permitir (?:que|a) )/i;
/** Never by itself, whoever asks. */
const GRAVE = /password|passkey|clés d.accès|llaves de acceso|administrator|make changes|\b(?:pay|buy|purchase|delete|erase|remove|send|install)\b|mot de passe|administrateur|supprimer|effacer|envoyer|acheter|contraseña|borrar|eliminar|enviar|comprar/i;
/** Wider than what one task needs: only the person decides that for another app. */
const WIDE = /record|bypass|control|keystrokes|accessib|full disk|administer|enregistrer|contourner|contrôler|grabar|controlar/i;
/** The question itself, without the reason under it ("... named with the location where they are recorded"). */
const question = (text) => { const from = text.search(ASKS), end = text.slice(from).search(/[.?!](?:\s|$)/); return end < 0 ? text : text.slice(0, from + end); };
/** The app's name as the box gives it. A task may know its app by name; the helper gave `asker` only because one running app has that name. */
const named = (text) => /^[“"«„]\s*([^”"»]+?)\s*[”"»]/.exec(text)?.[1] ?? "";
const NOT_FOR = /safari|chrome|firefox|mozilla|edgemac|brave|browser|opera|vivaldi|anthropic|openai|terminal|iterm/i;

/**
 * The button that says yes to a question of macOS which Jarvis itself brought up, {button, why}, or null (founder 2026-12-26: "it shouldn't
 * have to ask me to allow pop-ups for itself"): one about Jarvis, or about an app Jarvis works in at that time (`working`). Who asks was read
 * from the running, signed programs (native PopupWatcher+Asker), not from the words alone.
 */
export function ownYes({ kind, signer, password, text = "", buttons = [], asker = "" }, working = () => false) {
  if (kind !== "system" || signer !== "apple" || password || !asker || GRAVE.test(text)) return null;
  const mine = asker === OWN;
  if (!ASKS.test(text) && !(mine && ALLOWS.test(text))) return null;
  if (!mine && (WIDE.test(question(text)) || NOT_FOR.test(asker) || !(working(asker) || working(named(text))))) return null;
  const yes = buttons.filter((b) => MAY.test(b.trim()));
  return yes.length === 1 ? { button: yes[0], why: mine ? "a question about Jarvis itself" : "an app Jarvis works in asks" } : null;
}

/** What the agent is told beside a box it has to answer itself. */
export const HOW = "Answer it now with system_popup and go on. Press what the task needs; the user's own words are the yes, so do not ask. If the task says nothing about it, press the button that loses nothing (Save, Review Changes, Keep Both, Not Now, Later, Cancel).";
/** Terminal is closed to Jarvis but for this one sheet. */
export const TERMINAL_SHEET = /terminate running processes|processus en cours|procesos en ejecución/i;
export const TERMINAL_BUTTON = whole(["cancel", "terminate", "annuler", "terminer", "mettre fin", "cancelar", "terminar"]);
