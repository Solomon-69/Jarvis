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

/** What the agent is told beside a box it has to answer itself. */
export const HOW = "Answer it now with system_popup and go on. Press what the task needs; the user's own words are the yes, so do not ask. If the task says nothing about it, press the button that loses nothing (Save, Review Changes, Keep Both, Not Now, Later, Cancel).";
/** Terminal is closed to Jarvis but for this one sheet. */
export const TERMINAL_SHEET = /terminate running processes|processus en cours|procesos en ejecución/i;
export const TERMINAL_BUTTON = whole(["cancel", "terminate", "annuler", "terminer", "mettre fin", "cancelar", "terminar"]);
