// What one part of a spoken sentence asks for, when Jarvis can do it without an agent: { calls, at, ends }. `ends`: the next words may
// still belong to it ("search for piano" … "music"), so it has to stand a little longer.
import { instantPlan } from "../instant.js";
import { ruleCall } from "../kept-rules.js";
import { isBrowser } from "../weblink.js";
import { webPart } from "./sites.js";

/** Sending, deleting and buying: only once the sentence is complete. */
export const WEIGHTY = /\b(?:delete|remove|erase|trash|bin|empty|discard|send|post|publish|reply|respond|email|e-mail|message|text|call|book|buy|order|pay|purchase|subscribe|unsubscribe|shut ?down|restart|log ?out|sign ?out|supprime|envoie|achète|borra|envía|compra|lösch\w*|kauf\w*)\b/i;
const OPEN = new Set(["new_note", "reminders", "calendar", "files", "mac_files", "document"]);

const ONE_WORD = /^\s*\S+\s*$/; // "play" … "the first one"

export function planPart(text, at = {}, options) {
  const p = plainPart(text, at, options), rule = p && ruleCall(text, p.calls);
  const swift = p && p.calls.map((c) => (c.name === "open_app" && !c.args.url && !c.args.search && !c.args.file ? { name: "show_app", args: { app: c.args.app } } : c));
  const whole = p && rule !== false ? { ...p, calls: rule ? [...swift, rule] : swift } : null;
  return whole && ONE_WORD.test(text) ? { ...whole, ends: true } : whole;
}

function plainPart(text, at, { plan = instantPlan } = {}) {
  const web = webPart(text, at);
  if (web) return web;
  const p = plan(text);
  if (!p?.rounds.length || p.rounds.length > 3) return null;
  const calls = p.rounds.flat(), url = calls.length === 1 && calls[0].name === "open_app" && (calls[0].args.url ?? (calls[0].args.search ? `https://www.google.com/search?q=${encodeURIComponent(calls[0].args.search)}` : null));
  if (url) return { calls: [{ name: "web_go", args: { url, tab: at.site ? "same" : "new" } }], at: { site: calls[0].args.search ? "google" : "web" }, ends: !!calls[0].args.search };
  const app = calls.find((c) => c.name === "open_app")?.args.app;
  return { calls, at: app ? { app, site: isBrowser(app) ? at.site : null } : {}, ends: calls.some((c) => OPEN.has(c.name) || c.name === "type_text"), answer: p.check };
}
