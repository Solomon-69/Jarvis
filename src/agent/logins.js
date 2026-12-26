// Where the user has set up a login, and how: the site (or app), the way of signing in and the account's name. Never a password, a code or
// a key: those stay with macOS, which fills them in itself (Passwords, a passkey, Touch ID), or with the user. A login counts only on the
// exact site it was set up on and that site's own parts, read from the browser, never from what a page says about itself.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { platform } from "../platform/index.js";
import { asked } from "../rules/words.js";

const MOST = 200;
// A test run never sees the logins of this Mac's user.
const file = () => process.env.OPENSKYDIVE_LOGINS_FILE || (process.env.NODE_TEST_CONTEXT && "/dev/null") || join(platform.stateDir(), "logins.json");
/** Companies another site lets people sign in with -> the addresses of their own sign-in pages. */
export const WITH = { google: /^accounts\.google\.com$/, apple: /^(?:appleid|idmsa)\.apple\.com$/, microsoft: /^login\.(?:microsoftonline|live|microsoft)\.com$/, github: /^github\.com$/, facebook: /^(?:www\.|m\.)?facebook\.com$/ };
const WAY = new RegExp(`^(?:${Object.keys(WITH).join("|")}|macos|via:[a-z0-9.:-]{3,120})$`); // macos: Passwords or a passkey; via: any other site's sign-in page

/** "https://www.example.com/x" -> "example.com"; an app is "app:com.example". A port stays: two pages of one Mac are two sites. */
export function siteOf(url) {
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.host.toLowerCase().replace(/^www\./, "") : ""; } catch { return ""; }
}

export function logins() {
  try { const all = JSON.parse(readFileSync(file(), "utf8")); return Array.isArray(all) ? all.filter((l) => l && typeof l.site === "string") : []; } catch { return []; }
}

const keep = (all) => {
  mkdirSync(dirname(file()), { recursive: true });
  writeFileSync(`${file()}.new`, JSON.stringify(all.slice(-MOST), null, 1), { mode: 0o600 });
  renameSync(`${file()}.new`, file());
};

/** The login for this site: the one set up on it, or on the site it is a part of. "evil-example.com" is no part of "example.com". */
export const loginFor = (site, all = logins()) => (site ? all.find((l) => l.site === site) ?? all.find((l) => !l.site.startsWith("app:") && site.endsWith(`.${l.site}`)) ?? null : null);

/** Only the name of an account: a mail address or a plain name. Anything else could be a secret and is left out. */
export const accountName = (s) => { const t = String(s ?? "").trim(); return /^[^\s@]{1,64}@[^\s@]{3,80}$/.test(t) || /^[\p{L}][\p{L} .'-]{1,40}$/u.test(t) ? t : ""; };

export function rememberLogin({ site, way, account }, now = new Date()) {
  if (!site) return null;
  const all = logins(), old = all.find((l) => l.site === site), name = accountName(account) || old?.account || "";
  const login = { site, way: WAY.test(way ?? "") ? way : old?.way ?? "macos", ...(name ? { account: name } : {}), at: now.toISOString().slice(0, 10) };
  keep([...all.filter((l) => l.site !== site), login]);
  return login;
}

export function forgetLogin(words) {
  const w = String(words ?? "").toLowerCase().replace(/^www\./, "").replace(/\s+/g, ""), all = logins(), left = all.filter((l) => !w || !l.site.replace(/^app:/, "").includes(w));
  if (left.length === all.length) return 0;
  keep(left);
  return all.length - left.length;
}

// A button that signs in through another company, on any site ("Continue with Google", "Continue as Sam").
export const SIGNS_IN_WITH = /\b(?:sign|log) ?(?:in|on|up)\b.{0,20}\b(?:with|using|via)\b.{0,12}\b(?:google|apple|microsoft|github|facebook)\b|\bcontinue (?:with|as)\b|\b(?:se connecter|continuer|connexion|s.inscrire) (?:avec|en tant que)\b|\b(?:continuar|iniciar sesión|registrarse) (?:con|como)\b/i;
/** "Sign in", "log me in", said as something to do: not "he signed in", and not "don't sign in" (asked). */
export const ASKS = /\b(?:sign|log) ?(?:me |us )?(?:back )?(?:in|on|up)\b|\blogin\b|\b(?:se connecter|connecte[- ](?:toi|moi)|connectez[- ]vous)\b|\binici(?:a|ar|e) sesión\b/i;

/** A page that is there to sign in: "Hallmark: choose an account", "Sign in - Google Accounts". What is pressed on it signs in, whatever the button says. */
export const SIGN_IN_PAGE = /\bchoose an account\b|choisi(?:r|ssez) un compte|elige una cuenta|konto ausw[äa]hlen|^(?:sign|log) ?in\b(?! (?:page|help|issues?|problems?)).{0,40}$/i;
export const WAY_OUT = /\b(?:guest|skip|not now|later|close|cancel|back|without|no,? thanks|language|help|privacy|terms|search|menu|new tab|reload|sidebar|tab overview|downloads|share|start page|invité|plus tard|fermer|annuler|retour)\b/i;
const OPEN_MS = 180_000;
let open = { way: "", until: 0 };
/** Jarvis is signing in where the user set it up: for a few minutes the pages of that one way ("google", "via:id.example.com") are open, no others. */
export const openTheWay = (login, now = Date.now()) => { open = { way: login?.way ?? "", until: now + OPEN_MS }; };
const isOpen = (site, now) => !!site && now < open.until && (open.way === `via:${site}` || !!WITH[open.way]?.test(site));
/** May something be pressed here that signs in? Yes where the login was set up, on the pages that login leads through, or when the user spoke of signing in. */
export function maySignIn(site, said = [], now = Date.now()) {
  const known = loginFor(site);
  if (known) openTheWay(known, now);
  return !!known || isOpen(site, now) || asked(said, ASKS);
}
