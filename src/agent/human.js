// Answers in words anyone can read. The app shows and speaks a run's final text, so web addresses written out in full and reasons only a
// programmer could read are taken out here, before either sees them. The run's own record keeps what really happened.
const TECHNICAL = /\bHTTPS?\b(?!:\/\/)|\bstatus(?: code)? \d|\bE[A-Z]{5,}\b|\b[A-Za-z]*(?:Error|Exception)\b: |\berrno\b|\b(?:JSON|MCP|stdio|localhost|undefined|NaN|stack trace)\b|127\.0\.0\.1|\bcode -?\d+|\b(?:open|press|type|read|mac|system|run|quit)_[a-z_]+\b/;
const LONG = 40;

/** An address as people say it: "https://www.google.com/search?q=..." is "google.com"; a short one stays. */
const place = (url) => { try { return url.length > LONG || /%[0-9A-F]{2}/i.test(url) ? new URL(url).hostname.replace(/^www\./, "") : url; } catch { return ""; } };

export const isTechnical = (text) => TECHNICAL.test(String(text ?? ""));

/** The final text of a run as the user gets it. An unreadable reason of a failed run becomes "", for which the app has a plain sentence. */
export function humanFinal(text, ok = true) {
  if (typeof text !== "string") return text;
  if (!ok && isTechnical(text)) return "";
  return text.replace(/\s*\((https?:\/\/[^\s)]+)\)/g, (_, u) => (u.length > LONG || /%[0-9A-F]{2}/i.test(u) ? "" : ` (${u})`)).replace(/https?:\/\/[^\s)"'”>]+/g, (u) => { const end = /[.,;:!?]+$/.exec(u)?.[0] ?? ""; return place(u.slice(0, u.length - end.length)) + end; });
}
