// A web address that was heard wrong leads nowhere: "play tower of hanoi dot com" came as playtoweroofhanoi.com, the browser showed "can't find the
// server", and Jarvis went to another site instead (new-5, 27 Dec 2026). The name is asked for before the browser is given it. Only a doubled letter is put
// right by itself, and only when exactly one such address exists: a name guessed more freely can be somebody else's page.
import { lookup } from "node:dns/promises";
import { isKnownAddress } from "./sites.js";

const WAIT_MS = 700, SURE = "www.apple.com";
const late = (ms) => new Promise((r) => { const t = setTimeout(() => r("late"), ms); t.unref?.(); });
/** true, false, or null when it could not be found out in time. */
async function exists(host, find) {
  const r = await Promise.race([find(host).then(() => true, (e) => (e?.code === "ENOTFOUND" ? false : null)), late(WAIT_MS)]);
  return r === "late" ? null : r;
}

/** The same name with one doubled letter written once: "playtoweroofhanoi.com" -> ["playtowerofhanoi.com"]. */
export const single = (host) => {
  const dot = host.lastIndexOf("."), name = host.slice(0, dot), end = host.slice(dot);
  return [...new Set([...name].flatMap((c, i) => (i && c === name[i - 1] && /\p{L}/u.test(c) ? [name.slice(0, i) + name.slice(i + 1) + end] : [])))];
};

/** What to do with this address: {} as it is; { url, was } the one that exists; { none } there is no such site. */
export async function siteThere(url, { find = lookup } = {}) {
  let u;
  try { u = new URL(url); } catch { return {}; }
  if (!/^https?:$/.test(u.protocol) || isKnownAddress(url) || !/\.\p{L}{2,}$/u.test(u.hostname) || /\.(?:local|test|localhost)$/.test(u.hostname)) return {};
  if (await exists(u.hostname, find) !== false) return {};
  if (await exists(SURE, find) !== true) return {}; // no network, or a slow one: that says nothing about the name
  const there = (await Promise.all(single(u.hostname).map(async (h) => ((await exists(h, find)) === true ? h : null)))).filter(Boolean);
  if (there.length !== 1) return { none: u.hostname };
  const was = u.hostname;
  u.hostname = there[0];
  return { url: u.href, was };
}
