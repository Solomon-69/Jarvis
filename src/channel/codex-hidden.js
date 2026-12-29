// ChatGPT as the brain: the user's own, unmodified Codex CLI, signed in to their ChatGPT plan with Codex's own `codex login`, kept
// running out of sight (agent.hiddenAgent "codex"; hidden.js). It is one `codex app-server` process, spoken to in JSON-RPC lines:
//   service -> codex    initialize, model/list, thread/start with this app's instructions, then turn/start for a task and turn/steer for a correction
//   codex -> service    the same few, short tools that Claude has (src/fast/tools.js), as calls on the same line (item/tool/call)
// The thread is an isolated one: it has none of Codex's own tools (shell, files, browser, web search), none of the user's settings and
// plugins, only what the app gives it. A Codex that does not know such a thread gets the tools over MCP at /hand and runs read-only.
// Whether someone is signed in is asked with the exit code of `codex login status`.
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { platform } from "../platform/index.js";
import { channelTag } from "../agent/standby.js";
import { HiddenAgent, findBin } from "./hidden.js";
import { RENEW_TOKENS } from "./claude-hidden.js";
import { SERVER } from "./launch.js";
import { HAND_KEY } from "../fast/server.js";
import { fastTools } from "../fast/tools.js";
import { View } from "../fast/view.js";
import { FAST_PROMPT } from "../fast/words.js";

const list = (dir) => { try { return readdirSync(dir); } catch { return []; } };

/** Codex inside OpenAI's app. Its place there has changed before (Resources/codex, then Resources/codex-cli/bin/codex), so every folder of
 *  Resources whose name speaks of it is looked into as well. The same places as in app/Sources/OpenSkydive/Assistant.swift. */
export function inApps(home, dir = list) {
  const apps = ["/Applications", join(home, "Applications")].flatMap((d) => [join(d, "ChatGPT.app"), join(d, "Codex.app")]);
  return apps.flatMap((app) => {
    const res = join(app, "Contents/Resources");
    const named = dir(res).filter((n) => /codex/i.test(n) && !/\./.test(n) && n !== "codex").sort();
    return [join(res, "codex-cli/bin/codex"), ...named.flatMap((n) => [join(res, n, "bin/codex"), join(res, n, "codex")]), join(res, "codex")];
  });
}

export const codexBin = (env = process.env, exists = existsSync, dir = list) => env.OPENSKYDIVE_CODEX_BIN || findBin("codex", env, exists, inApps(env.HOME || homedir(), dir), dir);

// Everything of Codex's own that could act on the Mac or the web by itself.
const OFF = ["shell_tool", "unified_exec", "browser_use", "browser_use_external", "in_app_browser", "computer_use", "image_generation", "multi_agent", "apps", "plugins", "hooks", "goals"];

export const codexArgs = () => ["app-server", ...OFF.flatMap((f) => ["--disable", f])];

// Measured on 28 Dec 2026, low effort, one step: Terra 1.0 to 1.6 s on the quick level, 1.6 to 2.7 s without it.
const FIRST_CHOICES = ["gpt-6.1-terra", "gpt-6.2-sol", "gpt-6.1-sol"];
const QUICK = "priority"; // the level "Fast" of the user's own plan; it buys nothing

/** The model and its quick level: the user's own choice, else the first of ours that this account has, else what Codex itself would take. */
export function pickModel(models = [], wanted = "") {
  const has = (id) => models.find((m) => m.model === id);
  const m = has(wanted) ?? FIRST_CHOICES.map(has).find(Boolean); // a chosen model that the account no longer has is no reason to stand still
  return { model: m?.model ?? wanted, name: m?.displayName ?? wanted, tier: m?.serviceTiers?.some((t) => t.id === QUICK) ? QUICK : null };
}

/** What this account may choose from, ours first: [{ id, name }]. */
export const choicesOf = (models = []) => models.filter((m) => m.model && !m.hidden).map((m) => ({ id: m.model, name: m.displayName || m.model }))
  .sort((a, b) => rank(a.id) - rank(b.id));
const rank = (id) => { const i = FIRST_CHOICES.indexOf(id); return i < 0 ? FIRST_CHOICES.length : i; };

const tools = () => fastTools().map((t) => ({ type: "function", name: t.name, description: t.description, inputSchema: t.inputSchema }));

export const threadParams = ({ model, tier }) => ({
  ephemeral: true, isolatedDynamicTools: true, environments: [], ...(model && { model }), ...(tier && { serviceTier: tier }),
  baseInstructions: FAST_PROMPT, developerInstructions: "Work only with the tools given here.", dynamicTools: tools(),
});

/** For a Codex that knows no isolated thread. */
export const olderThreadParams = ({ port, model, tier, dir }) => ({
  cwd: dir, approvalPolicy: "never", sandbox: "read-only", ephemeral: true, ...(model && { model }), ...(tier && { serviceTier: tier }), baseInstructions: FAST_PROMPT,
  config: { web_search: "disabled", project_doc_max_bytes: 0,
    mcp_servers: { [SERVER]: { url: `http://127.0.0.1:${port}/hand`, http_headers: { Authorization: `Bearer ${HAND_KEY}` }, default_tools_approval_mode: "approve", tool_timeout_sec: 600, startup_timeout_sec: 20 } } },
});

/** An answer of the app's tools in the words of the app server. */
export const toolAnswer = (r) => ({ success: !r?.isError, contentItems: (r?.content ?? []).map((c) => (c.type === "image"
  ? { type: "inputImage", imageUrl: `data:${c.mimeType ?? "image/png"};base64,${c.data}` } : { type: "inputText", text: String(c.text ?? "") })) });

export const turnText = (msg) => channelTag(msg.type === "steer" ? { ...msg, text: `More from the user while you work on this: an addition or a correction. Do it as well before you answer:\n${msg.text}` } : msg);

const CUT_MS = 2000; // so long new words wait for a stopped turn to end
export class HiddenCodex extends HiddenAgent {
  static dir = () => join(process.env.OPENSKYDIVE_LOG_DIR ?? platform.stateDir(), "chatgpt");
  id = "codex";
  name = "codex";
  client = "chatgpt";
  statusArgs = ["login", "status"];

  key(s) { return `${s.codexModel ?? ""}|${s.codexEffort ?? ""}`; }
  model(s) { return s.codexModel || FIRST_CHOICES[0]; }
  newView() { return (this.view = new View()); }
  bin() { return codexBin(this.env); }

  launch(bin) {
    mkdirSync(this.dir, { recursive: true });
    return this.run(bin, codexArgs(), { cwd: this.dir, env: this.childEnv(), stdio: ["pipe", "pipe", "pipe"] });
  }

  send(child, method, params, then, failed) {
    const id = then ? (this.ids = (this.ids ?? 0) + 1) : undefined;
    if (then) this.asked.set(id, { then, failed });
    child.stdin.write(`${JSON.stringify({ ...(id !== undefined && { id }), method, ...(params && { params }) })}\n`);
  }

  // The thread opens at once, so the first task finds it ready; a task that comes sooner waits for it.
  greet(child, s) {
    this.gone = new AbortController(); // a reply that waits for the next words stops waiting when the session goes away
    child.once("exit", ((gone) => () => gone.abort())(this.gone));
    Object.assign(this, { asked: new Map(), thread: null, active: null, early: [], last: 0, words: "", cut: 0 });
    this.effort = s.codexEffort && s.codexEffort !== "default" ? s.codexEffort : s.codexEffort ? null : "low";
    const opened = (r) => {
      this.thread = r.thread.id;
      this.log(`codex: ${r.model ?? this.uses.model}${r.serviceTier ? `, level ${r.serviceTier}` : ""} answers`);
      for (const m of this.early.splice(0)) this.write(child, m);
    };
    const open = (models) => {
      this.uses = pickModel(models, s.codexModel);
      this.choices = choicesOf(models);
      this.send(child, "thread/start", threadParams(this.uses), opened, () =>
        this.send(child, "thread/start", olderThreadParams({ ...this.uses, port: this.port(), dir: this.dir }), opened));
    };
    this.send(child, "initialize", { clientInfo: { name: "jarvis", title: "Jarvis", version: "1" }, capabilities: { experimentalApi: true } }, () => {
      this.send(child, "initialized");
      this.send(child, "model/list", {}, (r) => open(r.data), () => open([]));
    });
  }

  write(child, msg) {
    if (!this.thread) { this.early.push(msg); return; }
    this.say(child, turnText(msg));
  }

  /** The user pressed Stop: the turn that runs ends as well (HiddenClaude.stopTurn). */
  stopTurn(child) {
    if (this.child !== child || !this.active || this.cut) return false;
    this.cut = Date.now();
    if (this.active !== "asked") this.interrupt(child); // else at once when the turn has its id: a thought just begun once went on after Stop
    return true;
  }

  interrupt(child) {
    this.send(child, "turn/interrupt", { threadId: this.thread, turnId: this.active });
  }

  /** Between Stop and the end of its turn a call still belongs to the task that was stopped. */
  owesReading() { return !!this.cut; }

  /** Words into the turn that runs, or a turn of their own. One that ends in the same moment takes nothing more: then they begin the next. */
  say(child, text) {
    const input = [{ type: "text", text, text_elements: [] }];
    const begin = () => { this.words = ""; this.active = "asked"; this.send(child, "turn/start", { threadId: this.thread, input, ...(this.effort && { effort: this.effort }) }, (r) => {
      if (this.active === "asked") this.active = r.turn?.id ?? null;
      if (this.cut && this.active) this.interrupt(child);
    }, () => { this.active = null; this.cut = 0; }); };
    if (!this.active) return begin();
    if (this.cut && Date.now() - this.cut > CUT_MS) { this.cut = 0; this.active = null; return begin(); } // it never said that it ended
    if (this.active === "asked" || this.cut) { setTimeout(() => { if (this.child === child) this.say(child, text); }, 20); return; }
    this.open = Math.max(0, this.open - 1);
    this.send(child, "turn/steer", { threadId: this.thread, expectedTurnId: this.active, input }, () => {}, () => { this.open++; this.active = null; begin(); });
  }

  /** One of the app's own tools; nothing else is ever carried out. */
  async tool(child, id, { tool, arguments: args }) {
    const answer = await this.channel.call(tool, args ?? {}, this.gone.signal, { fast: true }).catch((e) => ({ isError: true, content: [{ type: "text", text: `error: ${e.message}` }] }));
    if (this.child === child) child.stdin.write(`${JSON.stringify({ id, result: toolAnswer(answer) })}\n`);
  }

  /** It may end its turn with the answer in plain words and no `reply`: the task must not wait for more. */
  async plainEnd(child, text) {
    const back = await this.channel.plainEnd?.(text);
    if (!back || this.child !== child || this.open) return false;
    this.open++;
    this.say(child, back);
    return true;
  }

  event(child, e) {
    if (e.id !== undefined && !e.method) {
      const { then, failed } = this.asked.get(e.id) ?? {};
      this.asked.delete(e.id);
      if (!e.error) return void then?.(e.result ?? {});
      this.log(`codex: ${String(e.error.message).slice(0, 300)}`);
      if (failed) return void failed();
      if (!this.thread) child.kill();
      return;
    }
    if (this.talker?.event(e)) return;
    if (e.id !== undefined && e.method === "item/tool/call") return void this.tool(child, e.id, e.params ?? {});
    // It has nothing to ask the person: whatever it requests besides the app's tools is declined.
    if (e.id !== undefined) { child.stdin.write(`${JSON.stringify({ id: e.id, error: { code: -32601, message: "not available" } })}\n`); return; }
    const p = e.params ?? {};
    if (e.method === "thread/tokenUsage/updated") this.last = p.tokenUsage?.last?.inputTokens ?? this.last;
    if (this.view && this.last > RENEW_TOKENS) this.view.long = true;
    if (e.method === "item/completed" && p.item?.type === "agentMessage") this.words = String(p.item.text ?? "");
    if (e.method === "account/rateLimits/updated") this.plan = { hours: (p.rateLimits?.primary?.usedPercent ?? 0) / 100, week: (p.rateLimits?.secondary?.usedPercent ?? 0) / 100, resetsAt: p.rateLimits?.primary?.resetsAt ? p.rateLimits.primary.resetsAt * 1000 : null };
    if (e.method === "error") this.failed(child, p.error, p.willRetry);
    if (e.method !== "turn/completed") return;
    this.active = null;
    this.open = Math.max(0, this.open - 1);
    this.log(`codex turn ${p.turn?.status ?? "done"} ${p.turn?.durationMs ?? "?"}ms, ${this.last} tokens read`);
    if (p.turn?.error) this.failed(child, p.turn.error);
    const afresh = () => { if (this.child === child && this.state === "ready" && !this.open && !this.active && this.last > RENEW_TOKENS) this.renew(); };
    const wasCut = this.cut;
    this.cut = 0;
    if (this.child !== child || this.open || p.turn?.error || wasCut) return afresh();
    this.plainEnd(child, this.words.trim()).then((more) => { if (!more) afresh(); }, () => {});
  }

  failed(child, error, retrying = false) {
    const why = String(error?.message ?? "");
    this.log(`codex: ${why.slice(0, 300)}`);
    if (!retrying && (error?.codexErrorInfo === "usageLimitExceeded" || /usage limit/i.test(why))) return this.spent(child, this.plan?.resetsAt ?? undefined);
    if (!retrying && (error?.codexErrorInfo === "unauthorized" || /\b401\b|unauthorized|log ?in again/i.test(why))) this.signedOut(child);
  }
}
