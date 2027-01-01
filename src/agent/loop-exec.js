// The base of AgentRun that runs one tool call: its guards, the plan or tool itself, and its step events.
import { popupNote } from "./native-tools/popup.js";
import { settlePopups } from "./popups.js";
import { withRules } from "../rules/index.js";
import { resizeBar, wantsResize } from "./bar.js";
import { placeBar } from "./barplace.js";
import { changeSettings, wantsAppSettings } from "./appsettings.js";
import { hasShortcutArgs, wantsShortcutChange } from "./shortcuts.js";
import { PermissionError } from "./permgate.js";
import { lookupProductDocs } from "./product-docs.js";
import { forwardPoints, markScreen } from "../point/agent-tool.js";
import { nativeContext, runNativeTool } from "./native-tools/index.js";
import { NO_FREEFORM, freeformUnasked, notOpened, toPlan, browserPlan, openApp, openWeb, openSettings, wantsDraw, wantsFront, wantsQuit, wantsSettings } from "./tools.js";
import { resolveStep } from "../step.js";
import { stepNote } from "../action-result.js";
import { quotesPixels } from "./shots.js";
import { observeApp } from "../screentext.js";
import { laneOf } from "../lane-of.js";
import { canvasNote } from "../canvas.js";
import { unnamedWatcher } from "./keeps-open.js";
import { stageOf } from "./stage.js"; import { watched } from "./opened.js";

// The built-in agent is one owner of the element indices it reads (tools.js Runtime.run).
const KEEP = { reset: false }, OWNER = "jarvis:agent";
// Tools the user must have asked for in words: [asked(messages), the refusal otherwise].
const GUARDS = {
  activate_app: [wantsFront, "the user did not ask to bring an app to the front; operate it in the background"],
  open_settings: [wantsSettings, "the user did not ask for settings"],
  quit_app: [wantsQuit, "the user did not ask to close or quit an app"],
  resize_bar: [wantsResize, "the user did not ask to resize the command bar"],
  change_settings: [wantsAppSettings, "the user did not ask to change Jarvis's settings"],
};

export class LoopExec {
  // Run one tool call; never throws (errors go back to the model as the tool result).
  exec(call, signal, slot = 0, skipState = null) { return withRules(this.rules, () => this.execCall(call, signal, slot, skipState)); }

  async execCall(call, signal, slot, skipState) {
    const name = call.function.name;
    if (signal.aborted) return { call, text: "cancelled: the user interrupted before this ran" };
    let args;
    try { args = this.shots.toFrame(name, JSON.parse(call.function.arguments || "{}")); } catch { return { call, text: "error: arguments are not valid JSON" }; }
    const guard = GUARDS[name];
    if (this.shortcutOnly && !(name === "change_settings" && hasShortcutArgs(args))) {
      const err = new PermissionError(this.missingPermissions ?? ["screen-recording"]);
      this.code = "permission";
      return { call, text: `error: ${err.message}` };
    }
    const shortcutBlocked = name === "change_settings" && hasShortcutArgs(args) && !wantsShortcutChange(this.saidMessages());
    const p = shortcutBlocked ? { error: "shortcuts can only be changed when the user directly asks to change them" }
      : guard && !guard[0](this.saidMessages()) ? { error: guard[1] }
      : freeformUnasked(name, args, this.saidMessages().map((m) => m.content)) ? { error: NO_FREEFORM }
      : name === "quit_app" && unnamedWatcher(args.app, this.saidMessages()) ? { error: `${args.app} stays open: somebody may be watching or controlling the Mac with it, and the user did not name it` } : await browserPlan(name, args, toPlan);
    const denied = p.error || !this.gate ? null : await this.gate(name, args, signal);
    if (signal.aborted) return { call, text: "cancelled: the user interrupted before this ran" };
    this.emit({ type: "tool", name, args, state: "started" });
    this.status("acting", name);
    const t0 = Date.now();
    let out;
    try {
      const stage = stageOf(this); // the user sees the app that is worked in (stage.js)
      if (p.open && !p.web && stage.on) { p.front = await stage.bring(p.front); stage.is(p.open); }
      if (p.plan?.app && !p.error && !denied && name !== "draw" && name !== "quit_app") await stage.enter(p.plan.app);
      if (p.error || denied) out = { text: `error: ${p.error || denied}` };
      else if (p.web) out = { app: p.open, text: await watched(this.rt, "open_app", { app: p.open }, () => this.rt.run(() => openWeb(p.open, p.web, { signal, x: this.rt.engine?.x, ...stage.web(p.open) }), { ...KEEP, exclusive: true, label: `Jarvis open_app ${p.open} ${p.web.url} (foreground)` })) }, out.text += await this.clearPage(p.open, out.text); // weblink.js
      else if (p.open) {
        // The front is one for the whole host: bringing an app up waits for any drawing and runs alone.
        const opened = await watched(this.rt, "open_app", { app: p.open }, () => this.rt.run(() => openApp(p.open, { front: p.front, file: p.file }), { ...KEEP, ...(p.front ? { exclusive: true } : { app: p.open }), label: `Jarvis ${name} ${p.open}` }));
        // Opened by name after its bundle id was unknown (darwin.js openApp): say which name to use.
        const as = typeof opened === "string" && opened !== p.open ? `${opened} (no installed app has the id ${p.open}; call it "${opened}" from now on)` : p.open;
        const appName = typeof opened === "string" ? opened : p.open;
        if (p.file) await new Promise((r) => setTimeout(r, 300));
        const read = await this.rt.engine?.x?.ax?.(appName).catch((e) => ({ missing: notOpened(appName, e) })), state = typeof read === "string" ? read : null; // #21
        out = read?.missing ? { text: read.missing } : { ...(state && { app: appName, state }), text: p.file ? `ok: opened ${p.file} in ${as} (in the background)` : (p.front ? `ok: ${as} is now the front app` : `ok: ${as} is running in the background`) };
      }
      else if (p.settings) { await this.rt.run(() => openSettings(), { ...KEEP, exclusive: true, label: "Jarvis open_settings" }); out = { text: "ok: Jarvis Settings is open in front of the user" }; }
      else if (p.bar || p.place) out = { text: p.bar ? await resizeBar(p.bar) : await placeBar(p.place) };
      else if (p.appSettings) out = { text: await changeSettings(p.appSettings) };
      else if (p.productDocs) out = { text: lookupProductDocs(p.productDocs) };
      else if (p.forward || p.mark) out = { text: p.mark ? await markScreen({ args: p.mark, context: this.context, emit: this.emit, points: this.rt.points }) : await forwardPoints(this.rt.points, p.forward) };
      else if (p.native) out = await watched(this.rt, p.native.name, p.native.args, () => runNativeTool(p.native.name, p.native.args, nativeContext(this, signal))), stage.show(p.native.name, p.native.args, out);
      else if (p.observe) out = await this.rt.run(() => this.observe(p.observe), { ...KEEP, app: p.observe.app, owner: OWNER, label: `Jarvis observe ${p.observe.app}` });
      else out = await watched(this.rt, "act", p.plan, () => this.rt.run(() => this.plan(p.plan, signal, slot, skipState), { ...KEEP, ...laneOf("act", p.plan), owner: OWNER, label: `Jarvis ${name} ${p.plan.app}` }));
    } catch (e) {
      out = { text: `error: ${e.message}` };
    }
    // A macOS question that came up meanwhile (popup.js): the planner hears of it with the result it was waiting for.
    if (p.plan || p.observe || p.open || p.web) {
      const app = p.plan?.app ?? p.observe?.app ?? out.app, seen = await settlePopups(this.rt.engine?.x, app, { run: (fn) => this.rt.run(fn, { ...KEEP, app, owner: OWNER, label: `Jarvis pop-up ${app}` }) }).catch(() => ({ open: [], did: [] }));
      out.text += popupNote(seen.open, seen.did);
    }
    if (out.state) this.latest.set(out.app, out.state);
    const ok = !out.text.startsWith("error") && !out.text.startsWith("failed");
    if (ok && out.app) this.video?.watch(out.app);
    const tool = p.observe ? "observe" : p.open ? "open_app" : p.plan ? "act" : null;
    if (tool) {
      const app = p.observe?.app ?? p.plan?.app ?? p.open;
      this.appsUsed.add(app);
    }
    this.emit({ type: "tool", name, state: ok ? "done" : "failed", ms: Date.now() - t0, note: out.text.slice(0, 300), ...(out.timing && { timing: out.timing }) });
    return { call, ...out };
  }

  async observe({ app, screenshot }) {
    const drawMode = this.canDraw && (this.drawing || wantsDraw(this.saidMessages()));
    const { text, png, timing } = await observeApp(this.rt.engine.x, { app, screenshot, ...(screenshot && !drawMode && { max_width: this.shots.maxWidth, format: "jpeg" }) }), f0 = Date.now();
    const image = await this.shots.fit(app, png, { keepSize: quotesPixels(text) }); timing.fit_ms = Date.now() - f0;
    const canvas = png && drawMode ? canvasNote(png, this.shots.scaleOf(app)) : "";
    return { app, text: `ok: state of ${app} follows`, state: canvas ? `${text}\n\n${canvas}` : text, image, timing };
  }

  async plan(plan, signal, slot = 0, skipState = null) {
    const res = await this.rt.engine.plan(plan, { signal, onStep: (s) => { this.onStep(s, slot).catch(() => {}); }, ...(skipState && { skipState }) });
    const notes = res.events.map(stepNote).join("; "), text = res.ok ? `ok: ${notes} (${res.total_ms} ms)` : `failed: ${res.failed.error}`;
    const f0 = Date.now(), image = await this.shots.fit(plan.app, res.image); // timing: where the act spent its time (bench/speed)
    return { app: plan.app, text, state: res.state, image, failed: res.failed, timing: { ...res.timing, fit_ms: Date.now() - f0, steps: res.events.map((e) => [/(\w+)/.exec(e.step)?.[1] ?? "?", e.ms]) } };
  }

  // HUD step event: target in global screen points, the planner's agent name; calls of one turn may overlap, so each gets its own cursor.
  async onStep(step, slot = 0) {
    const ev = await resolveStep(this.rt.engine.x, this.latest.get(step.app), step);
    this.emit({ ...ev, agent: slot ? `${this.agent} ${slot + 1}` : this.agent, agent_id: `planner:${this.agent}${slot ? `#${slot + 1}` : ""}` });
  }
}
