// A search, or a site by its name, in a tab of its own, and the closing of just that tab. web_go (web-tools.js) stays in the tab of the site that is open; here five
// searches of one sentence are five tabs.
import { hands } from "../../hands.js";
import { applescript } from "../../osa/pool.js";
import { whichBrowser } from "../browser.js";
import { exec } from "../native-tools/sh.js";
import { tidyOf } from "../tidy.js";
import { typeAddress } from "../weblink.js";
import { isKnownAddress, isMapsPlace } from "./sites.js";

const EMPTY = /^(?:|about:blank|favorites:.*|topsites:.*|chrome:\/\/(?:newtab|new-tab-page).*|edge:\/\/newtab.*)$/i;
const asked = (url) => { try { return new URL(url).searchParams.get("q") ?? ""; } catch { return ""; } };

/** Opens `url` in a tab of its own; only an empty tab is used up, by the `first` one. True when it was sent. */
export async function openTab({ x, rt, app, url, first = false, run = exec }) {
  const show = !hands.apart, at = await x?.page?.(app).catch(() => null);
  if (show) tidyOf(rt).opened(app);
  const newTab = !(first && at && !at.none && EMPTY.test(String(at.url ?? "")));
  if (typeof x?.go === "function" && await x.go(app, url, { newTab, show })) return true;
  if (at?.title) { await typeAddress(x, app, url, { newTab: true }); return true; }
  await run("/usr/bin/open", [...(show ? [] : ["-g"]), "-a", app, url], { timeout: 6000 });
  return true;
}

export async function runSearchTab({ url, app: named, first = false } = {}, { rt, run = exec } = {}) {
  const place = isKnownAddress(url) || isMapsPlace(url), q = asked(url);
  if (!place && (!q || !/^https:\/\/www\.google\.com\/search\?/.test(url))) return { text: "error: not a search" };
  const x = rt?.engine?.x, app = named ?? (await whichBrowser("open_app")).app, ok = { app, text: place ? `ok: ${new URL(url).host} is open in a new tab` : `ok: Google is searching for ${q}` };
  try { await openTab({ x, rt, app, url, first, run }); return ok; } catch (e) { return { text: `error: ${e.message}` }; }
}

const quoted = (s) => `"${String(s).replace(/["\\]/g, "")}"`;
/** Closes the tab of this one search, wherever it is; every other tab stays. Only Safari lets that be done without a question. */
export async function closeSearchTab({ url, app = "Safari" }, { script = applescript } = {}) {
  if (isMapsPlace(url)) return { ok: false, text: "the map is still open" }; // its address changes as soon as it has loaded, so which tab it was is not sure
  const place = isKnownAddress(url), q = place ? new URL(url).host : asked(url), one = encodeURIComponent(q);
  if (!q || app !== "Safari") return { ok: false, text: `the tab of the search for ${q || "nothing"} is still open in ${app}` };
  const ways = [...new Set([`q=${one}`, `q=${one.replace(/%20/g, "+")}`, encodeURIComponent(`q=${one}`), encodeURIComponent(`q=${one.replace(/%20/g, "+")}`)])];
  const out = await script(`set n to 0
tell application "Safari"
repeat with w in windows
repeat with i from (count of tabs of w) to 1 by -1
set u to URL of tab i of w
if u is not missing value and ${place ? `(u starts with ${quoted(url.replace(/\/$/, ""))})` : `u contains "google." and (${ways.map((w) => `u contains ${quoted(w)}`).join(" or ")})`} then
close tab i of w
set n to n + 1
end if
end repeat
end repeat
end tell
return n as text`, { timeout: 4000 }).catch((e) => `error ${e.message}`);
  const n = Number(String(out).trim());
  return n > 0 ? { ok: true, text: `ok: closed the search for ${q}` } : { ok: false, text: `the search for ${q} was not closed: ${String(out).slice(0, 80)}` };
}
