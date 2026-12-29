// Answers in words anyone can read. The app shows and speaks a run's final text, so web addresses written out in full and reasons only a
// programmer could read are taken out here, before either sees them. The run's own record keeps what really happened.
import { written } from "./said.js";

const TECHNICAL = /\bHTTPS?\b(?!:\/\/)|\bstatus(?: code)? \d|\bE[A-Z]{5,}\b|\b[A-Za-z]*(?:Error|Exception)\b: |\berrno\b|\b(?:JSON|MCP|stdio|localhost|undefined|NaN|stack trace)\b|127\.0\.0\.1|\bcode -?\d+|\b(?:open|press|type|read|mac|system|run|quit)_[a-z_]+\b/;
// The names of this app's own parts and tools: "Allow mark_screen in Claude's permissions" is nothing a user can do.
const OURS = /\b[A-Za-z]+Helper\.app\b|\b(?:mark_screen|act_together|open_app|open_settings|change_settings|product_docs|forward_points|mac_settings|system_popup|system_appearance|new_note|check_dates|resize_bar|place_bar|hand_to_user|mcp__\w+)\b/;
const LONG = 40;

/** An address as people say it: "https://www.google.com/search?q=..." is "google.com"; a short one stays. */
const place = (url) => { try { return url.length > LONG || /%[0-9A-F]{2}/i.test(url) ? new URL(url).hostname.replace(/^www\./, "") : url; } catch { return ""; } };

export const isTechnical = (text) => TECHNICAL.test(String(text ?? "")) || OURS.test(String(text ?? ""));

/** The final text of a run as the user gets it. An unreadable reason of a failed run becomes "", for which the app has a plain sentence. */
export function humanFinal(text, ok = true) {
  if (typeof text !== "string") return text;
  if (!ok && isTechnical(text)) return "";
  return written(text.replace(/\s*\((https?:\/\/[^\s)]+)\)/g, (_, u) => (u.length > LONG || /%[0-9A-F]{2}/i.test(u) ? "" : ` (${u})`)).replace(/https?:\/\/[^\s)"'”>]+/g, (u) => { const end = /[.,;:!?]+$/.exec(u)?.[0] ?? ""; return place(u.slice(0, u.length - end.length)) + end; }));
}
