// Password fields: Jarvis never types a password (docs/rules.md). Before every typed text the service asks where it
// would go; a password field (macOS AXSecureTextField, a web page's input[type=password]) refuses the text. Executors
// without typeTarget (the chatgpt backend, test fakes) and pages without a DevTools port skip the check.
import { knownHighRisk } from "../executor/highrisk.js";
import { browserOf } from "../executor/browsers.js";
import { openPage } from "../web-core/web-cdp.js";

const ACTIVE_IS_PASSWORD = `() => { const e = document.activeElement; return !!e && (e.type === "password" || e.getAttribute("autocomplete") === "current-password"); }`;

// True when the next typed text in `app` would go into a password field.
export async function secureTarget(x, app, { open = openPage } = {}) {
  if (typeof x?.typeTarget === "function") {
    try { if ((await x.typeTarget(app))?.secure === true) return true; } catch { /* no answer: look in the page */ }
  }
  const b = browserOf(knownHighRisk(app));
  if (!b || b.id === "safari" || b.id === "firefox") return false;
  const page = await open(b.id).catch(() => null);
  if (!page) return false;
  try { return (await page.call(ACTIVE_IS_PASSWORD)) === true; } catch { return false; } finally { page.close(); }
}

export class PasswordFieldError extends Error {
  constructor(app) {
    super(`password field: the keyboard focus in ${app} is on a password field, and Jarvis never types a password, so nothing was typed. ` +
      "Only the user can type it. Do the rest of the task, then say this part was left out. Never ask the user to tell you the password.");
    this.code = "password_field";
  }
}

// Throws PasswordFieldError when typed text would go into a password field.
export async function checkSecureTyping(x, app, opts) {
  let target = null;
  if (typeof x?.typeTarget === "function") target = await x.typeTarget(app).catch(() => null);
  if (target?.closed) throw new Error(`nothing was typed: no box in ${app} is open for typing, and there the letters would be shortcuts. Click the number itself first, then type.`);
  if (await secureTarget(target ? { typeTarget: async () => target } : null, app, opts)) throw new PasswordFieldError(app);
}
