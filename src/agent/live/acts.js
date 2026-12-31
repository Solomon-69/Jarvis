// Does one plain part of a sentence, as a small run of its own beside whatever goes on, and knows how to take it back.
import { went } from "../same-tab.js";
import { randomUUID } from "node:crypto";
import { AgentRun } from "../loop.js";
import { InstantBrain } from "../instant-brain.js";
import { lastLevel, levelPassed } from "../levels.js";
import { runMac } from "../native-tools/mac.js";
import { runMacSettings } from "../native-tools/macsettings.js";
import { whichBrowser } from "../browser.js";
import { closeSearchTab } from "./search-tab.js";
import { setSubject } from "../subject.js";
import { frontApp } from "../../executor/pen.js";
import { hands } from "../../hands.js";
import { pauseLong } from "../long.js";

const OTHER_WAY = { scroll_down: "scroll_up", scroll_up: "scroll_down", back: "forward", forward: "back", next_tab: "previous_tab", previous_tab: "next_tab", new_tab: "close_tab", close_tab: "reopen_tab", zoom_in: "zoom_out", zoom_out: "zoom_in", full_screen: "leave_full_screen", play: "pause", pause: "play" };

/** What has to be known before `call`, to be able to take it back: a function that does so, or null. */
async function wayBack(runs, call) {
  const { rt } = runs, x = rt.engine?.x, a = call.args ?? {};
  if (call.name === "show_app") {
    const app = a.app === "browser" ? (await whichBrowser("open_app")).app : a.app, [ran, front] = await Promise.all([runs.early.running(app), frontApp().catch(() => null)]);
    return async () => {
      if (!ran) await rt.run(() => rt.engine.plan({ app, steps: [{ quit: true }], state: "none" }), { reset: false, app, label: `Jarvis takes back ${app}` });
      if (front?.name) await x?.raise?.(front.name).catch(() => {});
    };
  }
  if (call.name === "web_go") return async () => { const { app } = await whichBrowser("open_app"); await x.key(app, (went.get(a) ?? a.tab) === "same" ? "cmd+[" : "cmd+w"); };
  if (call.name === "search_tab") return () => closeSearchTab({ url: a.url, app: a.app ?? "Safari" });
  if (call.name === "mac_settings" && a.volume !== undefined) { const was = /(\d+)/.exec((await runMacSettings({ volume: "read" }).catch(() => null))?.text ?? "")?.[1]; return was ? () => runMacSettings({ volume: was }, { said: [] }) : null; }
  if (call.name === "mac" && a.do === "brightness") return () => { const l = lastLevel(); return l?.kind === "brightness" ? runMac({ do: "brightness", to: String(l.was) }, { rt, said: [] }) : null; };
  if (call.name === "in_front" && OTHER_WAY[a.action]) return () => one(runs, "", [{ name: "in_front", args: { ...a, action: OTHER_WAY[a.action] } }]);
  if (call.name === "mac" && a.do === "close_all" && a.only) return () => one(runs, "", a.only.map((app) => ({ name: "show_app", args: { app } })));
  if (call.name === "quit_app") return () => one(runs, "", [{ name: "show_app", args: { app: a.app } }]);
  return null;
}

async function one(runs, words, calls) {
  const { rt } = runs, texts = [];
  const brain = new InstantBrain({ rounds: calls.map((c) => [c]), check: (t) => { texts.push(...t); return { ok: true, text: String(t.at(-1) ?? "").split("\n")[0].replace(/^ok:\s*/, "") }; } }, { log: (s) => rt.log?.(s) });
  const run = new AgentRun({ id: randomUUID(), instruction: words || "take that back", brain, rt, agent: "Jarvis", verify: false,
    emit: (e) => { if (e.type === "step") runs.publish(e); else if (e.type === "tool") runs.publish({ ...e, type: "live", words }); } });
  const r = await run.start();
  run.release();
  return { ok: !!(r ?? run.result)?.ok, text: String((r ?? run.result)?.text ?? "").replace(/^NOT DONE:\s*/, "") };
}

export const actor = (runs) => async (calls, words) => {
  await pauseLong(runs, calls); // a game that Jarvis plays would go on pressing keys into what opens now
  hands.grace();
  if (!calls.some((c) => (c.name === "mac_settings" && c.args?.volume !== undefined) || (c.name === "mac" && c.args?.do === "brightness"))) levelPassed();
  const app = calls.find((c) => c.name === "show_app")?.args.app;
  if (app && app !== "browser") setSubject({ app });
  const back = [];
  for (const c of calls) { const b = await wayBack(runs, c).catch(() => null); if (b) back.unshift(b); }
  const r = await one(runs, words, calls);
  return { ...r, undo: async () => { let last; for (const b of back) last = await b(); return last; } };
};
