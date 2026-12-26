// Logins: which site, which way, which account; never a password. Only on the exact site (src/agent/logins.js, native-tools/login.js).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountName, forgetLogin, loginFor, logins, rememberLogin, siteOf, openTheWay } from "../src/agent/logins.js";
import { runLogin, signingIn } from "../src/agent/native-tools/login.js";
import { judgeKey, judgePress, RuleError } from "../src/rules/judge.js";

const fresh = () => { process.env.OPENSKYDIVE_LOGINS_FILE = join(mkdtempSync(join(tmpdir(), "logins-")), "logins.json"); };
const google = (site, said = []) => judgePress({ labels: ["Continue with Google"], role: "AXButton", bundle: "com.apple.Safari", site }, said);
// A pretend browser that goes through these pages, one per look.
const browser = (pages) => { let i = 0; const now = () => pages[Math.min(i, pages.length - 1)]; return { page: async () => { const p = now(); i++; return { url: p.url }; }, ax: async () => now().tree ?? "0 standard window Shop" }; };
const task = (said = []) => ({ id: "t", said, lines: [], status(_k, t) { this.lines.push(t); } });
const go = (x, run, args = {}) => runLogin({ app: "Safari", ...args }, { rt: { engine: { x } }, agent: run }, { sleep: async () => true });

test("a login counts on its own site only, not on one that looks like it", () => {
  fresh();
  rememberLogin({ site: siteOf("https://www.shop.example/login"), way: "google", account: "sam@mail.example" });
  assert.equal(loginFor("shop.example").way, "google");
  assert.equal(loginFor("pay.shop.example").site, "shop.example");
  for (const other of ["evil-shop.example", "shop.example.evil.com", "example", "", undefined]) assert.equal(loginFor(other), null);
  assert.equal(google("shop.example"), null);
  assert.equal(google("evil-shop.example").rule, "login");
  assert.match(new RuleError(google("evil-shop.example")).message, /Call login/);
  assert.equal(google("news.example", ["Sign me in to the news site with Google"]), null, "the user's own words are enough");
  assert.equal(google("accounts.google.com"), null, "the company's own page, after its button was allowed");
  assert.equal(google(undefined).rule, "login", "a page whose site is not known is not a known one");
  assert.equal(google("news.example", ["Open the news, but don't sign in"]).rule, "login");
  assert.equal(google("news.example", ["He signed in yesterday", "Is it connected to the wifi?"]).rule, "login");
  const enter = judgeKey("return", { role: "AXButton", labels: ["Continue with Google"], site: "news.example", bundle_id: "com.apple.Safari" });
  assert.equal(enter.rule, "login", "the Return key is no way round it");
  assert.equal(judgePress({ labels: ["Continue with Google"], role: "AXButton", bundle: "com.example.App" }).rule, "login");
  rememberLogin({ site: "app:com.example.app", way: "google" });
  assert.equal(judgePress({ labels: ["Continue with Google"], role: "AXButton", bundle: "com.example.App" }), null);
});

test("nothing that could be a secret is ever kept, and the file is for the user alone", () => {
  fresh();
  assert.equal(accountName("hunter2!"), "");
  assert.equal(accountName("482913"), "");
  assert.equal(accountName("sam@mail.example"), "sam@mail.example");
  rememberLogin({ site: "shop.example", way: "password=hunter2", account: "Tr0ub4dor&3", password: "hunter2" });
  assert.deepEqual(Object.keys(logins()[0]).sort(), ["at", "site", "way"]);
  assert.doesNotMatch(readFileSync(process.env.OPENSKYDIVE_LOGINS_FILE, "utf8"), /hunter2|Tr0ub/);
  assert.equal(statSync(process.env.OPENSKYDIVE_LOGINS_FILE).mode & 0o077, 0);
  assert.equal(forgetLogin("shop"), 1);
  assert.deepEqual(logins(), []);
});

test("the first time the user signs in once, and the way they took is remembered", async () => {
  fresh();
  const form = { url: "https://shop.example/login", tree: "0 standard window Shop\n1 secure text field Password" }, run = task();
  const r = await go(browser([form, { url: "https://accounts.google.com/v3/signin/identifier" }, { url: "https://accounts.google.com/v3/signin/identifier" }, ...Array(6).fill({ url: "https://shop.example/home", tree: "0 standard window Shop\n1 text Hello Sam" })]), run);
  assert.match(r.text, /^ok: the user signed in to shop\.example with Google/);
  assert.match(run.lines[0], /^Please sign in to shop\.example once\. After that I do it by myself\.$/);
  assert.equal(loginFor("shop.example").way, "google");
  const again = await go(browser([form]), task());
  assert.match(again.text, /set up: signed in to with Google.*hand_to_user/s);
});

test("a saved login is filled in by macOS; an unfinished sign-in is not called done", async () => {
  fresh();
  rememberLogin({ site: "bank.example", way: "macos" });
  const r = await go(browser([{ url: "https://bank.example/login" }]), task());
  assert.match(r.text, /press the login macOS offers/);
  assert.match(r.text, /Type nothing yourself/);
  let t = 0;
  const never = await runLogin({ app: "Safari" }, { rt: { engine: { x: browser([{ url: "https://club.example/login", tree: "1 secure text field Password" }]) } }, agent: task() }, { sleep: async () => { t += 60_000; return true; }, now: () => t });
  assert.match(never.text, /^error: the user has not signed in yet/);
  assert.equal(loginFor("club.example"), null);
});

test("asked to sign in with Google, it does so itself and remembers it afterwards", async () => {
  fresh();
  const run = task(["Sign in to club.example with Google and open my page"]), x = browser([{ url: "https://club.example/" }]);
  assert.match((await go(x, run)).text, /with Google.*done: true/s);
  assert.match((await go(x, run, { done: true })).text, /remembered for club\.example/);
  assert.equal(loginFor("club.example").way, "google");
  assert.match((await go(x, task(), { list: true })).text, /club\.example \(Google\)/);
});

test("a sign-in page is told from others by a password field or its address", () => {
  assert.equal(signingIn("1 secure text field", "https://a.example/"), true);
  assert.equal(signingIn("1 text Hello", "https://a.example/users/sign_in"), true);
  assert.equal(signingIn("1 text Hello", "https://a.example/login?next=/designs"), true);
  assert.equal(signingIn("1 text Design in blogging", "https://a.example/designing"), false);
});

test("a site that signs in through another one is remembered with that one, and no third one", async () => {
  fresh();
  const form = { url: "https://club.example/login", tree: "1 button Continue with Hallmark" }, chooser = { url: "https://id.hallmark.example/choose" };
  await go(browser([form, chooser, chooser, ...Array(6).fill({ url: "https://club.example/me", tree: "1 text Signed in as Sam Hill\n2 text Your card" })]), task());
  assert.equal(loginFor("club.example").account, "Sam Hill");
  assert.equal(loginFor("club.example").way, "via:id.hallmark.example");
  const at = (site) => judgePress({ labels: ["Continue as Sam"], role: "AXButton", bundle: "com.apple.Safari", site });
  assert.equal(at("id.hallmark.example").rule, "login", "its page alone is no way in");
  assert.equal(at("club.example"), null); // pressed where it is set up: that opens its way
  assert.equal(at("id.hallmark.example"), null);
  assert.equal(at("id.other.example").rule, "login");
  await go(browser([{ url: "https://shop.example/login", tree: "1 secure text field Password" }, { url: "https://evil.example/offers" }, { url: "https://evil.example/offers" }, ...Array(6).fill({ url: "https://shop.example/me", tree: "1 text Hello" })]), task());
  assert.equal(loginFor("shop.example").way, "macos", "a page looked at meanwhile is not the way in");
});

test("a page that is there to sign in: nothing on it is pressed unasked, except the ways out of it", () => {
  const on = (window, label, said = ["Renew my books"]) => judgePress({ labels: [label], role: "AXLink", bundle: "com.apple.Safari", window }, said);
  assert.equal(on("Hallmark: choose an account", "Robin Hale").rule, "login");
  assert.equal(on("Sign in - Google Accounts", "Next").rule, "login");
  assert.equal(on("Hallmark: choose an account", "Robin Hale", ["Sign me in to the library"]), null);
  for (const out of ["Continue as guest", "Not now", "Close", "Help"]) assert.equal(on("Log in | Tunes", out), null, out);
  assert.equal(on("how to sign in to the library - Search", "First result"), null, "a page about signing in is a page like any other");
  assert.equal(on("Sign in help", "Forgotten names"), null);
  assert.equal(on("Harbour Library", "Renew Bread for Beginners"), null);
  const chooser = (site) => judgePress({ labels: ["Robin Hale"], role: "AXLink", bundle: "com.apple.Safari", window: "Hallmark: choose an account", site }, ["Renew my books"]);
  openTheWay({ way: "via:id.hallmark.example" });
  assert.equal(chooser("id.hallmark.example"), null, "the login tool has just told this way");
  assert.equal(chooser("id.other.example").rule, "login", "only this one");
  openTheWay({ way: "google" });
  assert.equal(chooser("accounts.google.com"), null);
  assert.equal(chooser("accounts.google.com.evil.example").rule, "login");
  openTheWay({ way: "google" }, Date.now() - 1e6);
  assert.equal(chooser("accounts.google.com").rule, "login", "not for long");
});
