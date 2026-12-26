// login: a page or app wants the user signed in. Where they have set it up before, it says how to get in again; where not, it asks them to
// sign in once, waits, and remembers the way from then on. It reads the address from the browser, and never a field's words.
import { asked } from "../../rules/words.js";
import { ASKS, WITH, openTheWay, loginFor, logins, forgetLogin, rememberLogin, siteOf } from "../logins.js";
import { yourTurn } from "./handover.js";
import { frontApp } from "../../executor/pen.js";
import { rememberedNote } from "./remember.js";

const POLL_MS = 1000, STEADY = 2, LIMIT_MS = 20 * 60_000;
export const LOGIN_HELP = "A page or app that the task needs wants the user signed in: call this first. It says how this very site is signed in to (with Google, by macOS Passwords, a passkey), " +
  "or asks the user to sign in once, waits and remembers it for good. No password or code ever goes through you.";
export const LOGIN_PROPERTIES = {
  app: { type: "string", description: "The browser or app that wants it; the one in front when left out" },
  again: { type: "boolean", description: "true when the way it gave did not work: the user does it once more" },
  account: { type: "string", description: "The account's name, when it can be seen after signing in" },
  done: { type: "boolean", description: "true after you signed in because the user asked for it: the way is remembered" },
  list: { type: "boolean", description: "Only say which logins are set up" },
  forget: { type: "string", description: "The site whose login is to be forgotten" },
};
const WANTS = /\b(?:logins?|log(?:ged)? ?(?:in|out)|sign(?:ed)? ?(?:in|out)|accounts?)\b/i;
export const wantsLogin = (messages) => messages.some((m) => m.role === "user" && typeof m.content === "string" && WANTS.test(m.content));

const from = new WeakMap(); // the task -> the site it began to sign in on
const NAMES = { google: "Google", apple: "Apple", microsoft: "Microsoft", github: "GitHub", facebook: "Facebook" };
const wayName = (way) => NAMES[way] ?? (way?.startsWith("via:") ? way.slice(4) : undefined);
/** How to get in, for the model. */
export function howTo({ site, way, account }) {
  const who = account ? `the account “${account}”` : /sign|account/i.test(rememberedNote()) ? "the account the user asked you to keep to" : "the account that is there";
  const stay = " Where the page offers to stay signed in, take it.", check = " Touch ID, a code or a check that they are human is theirs: hand_to_user, then go on.";
  if (NAMES[way]) return `ok: ${site.replace(/^app:/, "")} is set up: signed in to with ${NAMES[way]}. Press its button for ${NAMES[way]}, choose ${who}, and confirm only that it may know name and address.${stay}${check}`;
  if (way?.startsWith("via:")) return `ok: ${site} is set up: signed in to through ${way.slice(4)}. Press the button that leads there, choose ${who}, and confirm.${stay}${check}`;
  return `ok: ${site.replace(/^app:/, "")} is set up: macOS fills the login in. Click into its first field, and press the login macOS offers right under it (${who}), or its passkey; then the page's own sign-in button. Type nothing yourself.${stay}${check}`;
}

/** Is this still a page to sign in on? Seen by a password field or by its own address. */
export const signingIn = (tree, url) => /secure text field/i.test(tree ?? "") || /(?:^|[/._-])(?:sign[-_]?in|log[-_]?in|sso|oauth\d?|authorize|session\/new|connexion)(?:$|[/._?#-])/i.test((() => { try { const u = new URL(url); return u.pathname; } catch { return ""; } })());

const nap = (ms, signal) => new Promise((ok) => { const t = setTimeout(ok, ms, true); signal?.addEventListener("abort", () => { clearTimeout(t); ok(false); }, { once: true }); });

/** The site a sign-in page of another company leads back to, as its own address says. */
const behind = (url) => { try { const p = new URL(url).searchParams; for (const k of ["redirect_uri", "continue", "return_to", "service"]) if (/^https?:/.test(p.get(k) ?? "")) return siteOf(p.get(k)); } catch {} return ""; };
/** A site as people say it: "github.com", and a page on this Mac is "this page". */
const siteName = (s) => (/^(?:localhost|127\.|\[)/.test(s) ? "this page" : String(s).replace(/^app:|^www\./g, ""));
/** A page that greets somebody who is in. */
const INSIDE = /\b(?:signed|logged) in as\b|\b(?:sign|log) ?out\b|\bd[ée]connexion\b|\bcerrar sesi[óo]n\b/i;

export async function runLogin(args = {}, { rt, agent: run, signal } = {}, { front = frontApp, sleep = nap, now = Date.now } = {}) {
  if (args.list) { const all = logins(); return { text: all.length ? `ok: Logins set up: ${all.map((l) => `${l.site.replace(/^app:/, "")} (${wayName(l.way) ?? "macOS Passwords"})`).join(", ")}.` : "ok: No logins are set up yet." }; }
  if (args.forget) { const n = forgetLogin(args.forget); return { text: n ? `ok: The login for ${args.forget} is forgotten.` : `error: no login is kept for “${args.forget}”` }; }
  const x = rt?.engine?.x, app = args.app || (await front().catch(() => null))?.bundle;
  if (!x || !app) return { text: "error: no app is in front" };
  const at = async () => { const url = (await x.page?.(app).catch(() => null))?.url ?? ""; return { url, site: siteOf(url) }; };
  const here = await at(), site = here.site || `app:${String((await x.probe?.(app).catch(() => null))?.bundle_id ?? app).toLowerCase()}`, known = loginFor(site) ?? loginFor(behind(here.url));
  const wished = asked(run?.said, ASKS), named = wished ? Object.keys(NAMES).find((k) => run.said.some((s) => ASKS.test(s) && s.toLowerCase().includes(k))) : null;
  if (args.done && wished) { const kept = rememberLogin({ site: from.get(run) ?? site, way: named, account: args.account }); return { text: `ok: remembered for ${kept.site.replace(/^app:/, "")}. Go on with the task.` }; }
  if (known && !args.again) { openTheWay(known); return { text: howTo(known) }; }
  if (!run) return { text: "error: login works only inside a task" };
  if (named && !args.again) { openTheWay({ way: named }); from.set(run, site); return { text: `${howTo({ site, way: named })} When you are in, call login with done: true.` }; }
  // The user signs in themselves, once. The way they take is seen by whose page they pass through.
  yourTurn(run, `Please sign in to ${siteName(here.site ? site : app)} once. After that I do it by myself.`);
  rt?.log?.(`agent ${run.id}: login: waiting for the user on ${site}`);
  const t0 = now();
  let way = "macos", still = 0, last = here.url;
  const began = await x.ax(app).catch(() => ""), wanted = signingIn(began, here.url), through = !!here.site && (Object.values(WITH).some((re) => re.test(here.site)) || /choose an account|choisir un compte/i.test(began.slice(0, 300)));
  while (now() - t0 < LIMIT_MS && !signal?.aborted) {
    if (!(await sleep(POLL_MS, signal))) break;
    const p = await at();
    if (p.site && p.site !== here.site) way = Object.keys(WITH).find((k) => WITH[k].test(p.site)) ?? (signingIn("", p.url) || /^(?:login|auth|id|idp|sso|accounts?|signin|identity)\./.test(p.site) ? `via:${p.site}` : way);
    // It began on the page of the one who signs in ("choose an account"): the site is where that leads, once it greets them.
    if (through && p.site && p.site !== here.site && !signingIn("", p.url)) {
      const page = await x.ax(app).catch(() => "");
      if (!INSIDE.test(page)) continue;
      const kept = rememberLogin({ site: p.site, way: Object.keys(WITH).find((k) => WITH[k].test(here.site)) ?? `via:${here.site}`, account: args.account || signedInAs(page) });
      run.status("planning", "continuing");
      return { text: `ok: the user signed in to ${kept.site}, and it is remembered. Observe the page again and go on with the task.` };
    }
    const tree = p.site === here.site ? await x.ax(app).catch(() => null) : null; // only the site's own page is read
    const inside = tree !== null && !signingIn(tree, p.url) && (wanted || p.url !== here.url || changed(began, tree));
    still = inside && p.url === last ? still + 1 : 0;
    last = p.url;
    if (still < STEADY) continue;
    const kept = rememberLogin({ site, way, account: args.account || signedInAs(tree) });
    run.status("planning", "continuing");
    return { text: `ok: the user signed in to ${site.replace(/^app:/, "")}${wayName(kept.way) ? ` with ${wayName(kept.way)}` : ""}, and it is remembered. Observe the page again and go on with the task.` };
  }
  return { text: signal?.aborted ? "cancelled: the user spoke or stopped the task" : "error: the user has not signed in yet. Finish what can be done without it, and say that this part waits for their login." };
}

/** "Signed in as Robin Hale": the name the page gives, so that the same account is taken next time. */
export const signedInAs = (tree) => /\b(?:signed|logged) in as:? +([^\n",(|]{2,60})/i.exec(tree ?? "")?.[1].trim() ?? "";

/** Another page than before, not only a moving line: a third of its rows are new. */
const changed = (a, b) => { const before = new Set(String(a).split("\n")), rows = String(b).split("\n"); return rows.filter((r) => !before.has(r)).length > rows.length / 3; };
