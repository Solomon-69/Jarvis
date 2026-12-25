// The second half of "do this, then that": "open Notes, then close it", "zoom in, then reset", "switch to dark, then light". The words
// come back whole, so instant.js reads them like any other request; what it cannot place stays as it was said.
const same = (pair, to) => [pair, to];
const AFTER = [
  // [what was said before, what is said now, the whole words]
  same([/^turn on (.+)$|^turn (.+) on$/i, /^(?:turn it |switch it )?off(?: again)?$/i], (m) => `turn off ${m[1] ?? m[2]}`),
  same([/^turn off (.+)$|^turn (.+) off$/i, /^(?:turn it |switch it )?(?:back )?on(?: again)?$/i], (m) => `turn on ${m[1] ?? m[2]}`),
  same([/\bdark\b/i, /^(?:back to )?light(?: again)?$/i], () => "switch to light mode"),
  same([/\blight\b/i, /^(?:back to )?dark(?: again)?$/i], () => "switch to dark mode"),
  same([/^hide the dock$/i, /^show it(?: again)?$/i], () => "show the dock"),
  same([/^show hidden files$/i, /^hide (?:them|it)(?: again)?$/i], () => "hide hidden files"),
  same([/^close (?:this|the|that) tab$/i, /^(?:bring it back|reopen it|open it again)$/i], () => "reopen the tab"),
  same([/^zoom (?:in|out)$/i, /^(?:reset|reset it|back to normal|normal size)$/i], () => "actual size"),
  same([/^zip (?:the|that) folder$/i, /^unzip it$/i], () => "unzip it"),
  same([/^(?:bin|trash|delete) .+$/i, /^(?:undo|undo it|undo that|put it back)$/i], () => "put it back"),
];
const MODE = /^(?:switch|change|set (?:it|the mac)?|go)\s*to\s+(dark|light)$/i;

/** `t` in whole words, read after `before` (the part said just before it) and with `app` as the app last opened. */
export function followUp(t, before = "", app = null) {
  const mode = MODE.exec(t);
  if (mode) return `switch to ${mode[1]} mode`;
  for (const [[was, now], to] of AFTER) { const m = was.exec(before); if (m && now.test(t)) return to(m); }
  if (app && app !== "browser" && /^(?:close|quit|exit) (?:it|that|that app)(?: again)?$/i.test(t)) return `quit ${app}`;
  if (app && app !== "browser" && /^hide (?:it|that app)$/i.test(t)) return `hide ${app}`;
  return t;
}
