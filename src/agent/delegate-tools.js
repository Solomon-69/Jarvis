// The base of DelegateRun that runs the agent's tool calls here, and tells the HUD their steps.
import { EXCEL_ASKED, excelNotNumbers } from "./native-tools/iwork.js";
import { callsUnasked } from "./app-not-person.js";
import { hands, openBehind } from "../hands.js";
import { fileShown, shownWords } from "./file-shown.js";
import { execFile } from "node:child_process";
import { isNativeTool, nativeContext, runNativeTool } from "./native-tools/index.js";
import { quickest } from "../fast/quickest.js"; import { watched } from "./opened.js";
import { withRules } from "../rules/index.js";
import { NO_FREEFORM, freeformUnasked, openApp, openSettings, ownBoard, wantsDraw } from "./tools.js";
import { wantsDrawing } from "../drawing/words.js";
import { surelyInFront } from "./in-front.js";
import { stageOf } from "./stage.js";
import { openWeb, webTarget } from "./weblink.js";
import { appOfAddress, throughApp } from "../maps/app-links.js"; import { cloudAppFor, cloudNote } from "./cloud-game.js";
import { readRoute, routeOf } from "../maps/route.js"; import { cardOf, cardThere } from "../maps/place.js";
import { afterOpen, clearInResult, wallIn } from "../popups/watch.js";
import { resizeBar } from "./bar.js";
import { placeBar } from "./barplace.js";
import { changeSettings } from "./appsettings.js";
import { hasShortcutArgs, wantsShortcutChange } from "./shortcuts.js";
import { lookupProductDocs } from "./product-docs.js";
import { forwardPoints } from "../point/agent-tool.js";
import { markScreen } from "../point/mark.js";
import { agentName, resolveStep } from "../step.js";
import { isDrawAction } from "../discovery/index.js";
import { runShort, togetherPlans, byPlace, drawsIn, actTogether } from "./together.js";
import { appFor } from "../fast/plan.js";
import { CLIENT, text } from "./delegate-common.js";
import { imageSize } from "../vision/grounding.js";

const COVERED_MS = 1500, PLACE_MS = 600; // how long the place itself is seen in Maps before the ways there

/** How long each step of an act took, for the measuring of pauses. */
const stepTimes = (r) => { try { return (r.structuredContent ?? JSON.parse(r.content[0].text)).events.map((e) => e.ms ?? 0); } catch { return []; } };

/** For a request for a picture nothing of this is opened: no other board, and no page with a photo (the one Jarvis draws from is never shown). */
const PICTURE_PAGE = /excalidraw|tldraw|https?:\/\/[^"]*(?:images?|photos?|pictures?|wallpaper|unsplash|pexels|pixabay|flickr|wikimedia|openverse|inaturalist|shutterstock|istock|getty|adobe|tbm=isch|udm=2)/i;

/** Tools that look something up on the web, in sight of the user. */
const WEB_TOOLS = new Set(["look_up", "web_go", "web_there", "search_tab", "app_web", "pick_result"]);
const SEARCH_PAGE = /https?:\/\/|\b(?:google|bing|duckduckgo|yahoo|pinterest|safari|chrome|browser)\b|\bsearch(?:es|ing)?\b/i;
const SAYS_PHOTO = /\bphoto(?:s|graphs?)?\b/i;

/**
 * "Draw …" never ends as a search on the screen (Solomon, 31 Dec 2026): the picture Jarvis draws from is found out of sight.
 * True for a step that would look the thing to draw up where the user sees it, unless their own sentence speaks of a photo.
 */
export function searchesForDrawing(name, args, said) {
  if (name === "draw_picture" || typeof said !== "string" || SAYS_PHOTO.test(said)) return false;
  const subject = wantsDrawing(said)?.subject;
  if (!subject) return false;
  const told = JSON.stringify(args ?? {}).toLowerCase();
  if (!WEB_TOOLS.has(name) && !SEARCH_PAGE.test(told)) return false;
  const words = subject.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3 || /^\p{Lu}/u.test(w));
  return words.some((w) => told.includes(w)) || /\b(?:images?|pictures?|photos?|drawings?|wallpapers?)\b/.test(told);
}

export class DelegateTools {
  /** `growing`: { feed, skipState } of an act whose steps are still being written (fast/plan.js). */
  async execute(name, args, growing = {}) {
    if (this.inbox.length && !this.soft) return text(`not run: the user spoke before this ${name} started.`, true);
    const together = name === "act_together" ? togetherPlans(args) : null;
    if (together?.error) return text(`error: ${together.error}`, true);
    // draw takes the real mouse and the front app: only for a task where the user asked for a picture.
    const draws = name === "act" ? Array.isArray(args.steps) && args.steps.some((s) => s && "draw" in s)
      : isDrawAction(name, args) ? true : !!together && drawsIn(together.plans);
    if (draws && !wantsDraw(this.said.map((content) => ({ role: "user", content })))) {
      return text("not run: draw moves the user's mouse and front app; use it only when the user asks for a drawing.", true);
    }
    if (this.said?.length && name !== "draw_picture" && (draws || PICTURE_PAGE.test(JSON.stringify(args ?? {})) || searchesForDrawing(name, args, this.said.at(-1))) && ownBoard([{ role: "user", content: this.said.at(-1) }])) {
      return text("not run: call draw_picture now, with what the user wants to see as its subject: it draws the picture on a board of its own. Earlier drawings do not count for this request. Only if draw_picture itself answers with an error, tell the user so and stop; never make the picture from shapes.", true);
    }
    if (freeformUnasked(name, args, this.said)) return text(NO_FREEFORM, true);
    this.stats.tool_calls++;
    this.emit({ type: "tool", name, args, state: "started" });
    this.status("acting", name);
    const t0 = this.stages.begin(name);
    const ctl = new AbortController();
    this.ctls.add(ctl);
    const signal = ctl.signal;
    let result;
    try {
      if (name === "act" && args.app && !draws) await stageOf(this).enter(args.app); // the user sees the app that is worked in (stage.js)
      if (together && !draws) await stageOf(this).together(together.plans.map((p) => p.plan.app), { fixed: byPlace(together.plans) });
      const job = async () => (name === "open_app" ? await this.open(args, signal) : name === "open_settings" ? await this.settings()
        : name === "resize_bar" ? await this.resize(args) : name === "place_bar" ? await this.place(args) : name === "change_settings" ? await this.changeSettings(args)
        : isNativeTool(name) ? await this.direct(name, args, signal)
        : name === "product_docs" ? this.productDocs(args)
        : name === "forward_points" ? await this.forwardPoints(args)
        : name === "mark_screen" ? await this.markScreen(args)
        : together ? await actTogether(together.plans, (plan, cursor) => withRules(this.rules, () => runShort(plan, { open: (a) => this.open(a), act: (one) => this.rt.call("act", one, CLIENT, { signal, onStep: (s) => this.stepped(s, cursor) }) })))
          : await withRules(this.rules, () => this.rt.call(name, args, CLIENT, { signal, onStep: (s) => this.stepped(s), ...growing })));
      result = await watched(this.rt, name, args, job, !!growing?.feed);
      // A cookie question over the page is answered here, so no step of the agent is spent on it (src/popups/).
      if ((name === "observe" || name === "act") && args.app && !signal.aborted && await clearInResult(this.rt, String(args.app), result.content?.map((c) => c.text ?? "").join("\n"))) {
        result = name === "observe" ? await withRules(this.rules, () => this.rt.call(name, args, CLIENT, { signal }))
          : { ...result, content: [...result.content, text("A cookie question that covered the page was answered meanwhile: observe again before using element numbers.").content[0]] };
      } else if (name === "observe" || name === "act") {
        const wall = wallIn(result.content?.map((c) => c.text ?? "").join("\n"));
        if (wall) result = { ...result, content: [...result.content, text(wall).content[0]] };
      }
    } catch (e) {
      result = text(`error: ${e.message}`, true);
    } finally { this.ctls.delete(ctl); }
    if (signal.aborted) result = text(`interrupted: ${signal.reason?.message ?? "aborted"} before the step finished.`, true);
    const note = result.content?.find((c) => c.type === "text")?.text ?? "";
    this.remember(name, args, note);
    const timing = this.stages.end(name, t0, result);
    this.emit({ type: "tool", name, state: result.isError ? "failed" : "done", ms: Date.now() - t0, note: note.slice(0, 300), ...(timing && { timing }), ...(name === "act" && { steps_ms: stepTimes(result) }) });
    if (!this.result) this.status("planning");
    return result;
  }

  // A whole job in one call, without the screen (native-tools/).
  async direct(name, args, signal) {
    if (name === "numbers" && excelNotNumbers(args, [this.said ?? ""].flat().join(" "))) return text(EXCEL_ASKED, true);
    const r = await quickest(this, name, args, () => withRules(this.rules, () => runNativeTool(name, args, nativeContext(this, signal))));
    stageOf(this).show(name, args, r);
    const out = text(r.text, r.text.startsWith("error"));
    if (r.image) out.content.push({ type: "image", data: r.image.toString("base64"), mimeType: imageSize(r.image)?.mime ?? "image/png" }); // slides: a look at its own work
    for (const i of r.images ?? []) out.content.push({ type: "image", data: i.data.toString("base64"), mimeType: i.mimeType });
    return out;
  }

  // Bringing an app to the front is a foreground request: it waits for any drawing and runs alone
  // (lanes.js, desk.js); a background launch waits only for its app.
  async open({ app, front = false, url, search, file }, signal = null) {
    ({ app, url, file } = throughApp({ app, url, file }));
    const way = file && routeOf(file);
    if (way) file = way.url; // leave= and arrive= are words of our own
    // A mail address with its subject and text opens as a finished draft in Mail; nothing is sent.
    const mail = [url, app].find((s) => /^mailto:/i.test(String(s ?? "")));
    if (mail) {
      const by = app && app !== mail ? app : "Mail";
      stageOf(this).is(by);
      await this.queued(() => new Promise((done, fail) => execFile("/usr/bin/open", openBehind(["-a", by, mail]), (e) => (e ? fail(e) : done()))), { reset: false, exclusive: true, label: `${CLIENT} open draft (foreground)` });
      return text(`ok: a draft with this address, subject and text is open in ${by}, not sent. That is all of it: it stays open, do not save or check it`);
    }
    if (!app && !file) return text("error: app is required", true);
    if (!file && callsUnasked(app, (this.said ?? []).join(" "))) return text(`error: nobody is to be called or looked up in these words, so ${app} was not opened. If a name in them makes no sense, it was probably heard wrong: an app or a website that sounds like it is meant`, true);
    if (file) {
      const by = app ?? appFor(file);
      stageOf(this).is(by);
      const placed = way && stageOf(this).on && !hands.apart;
      const mapsSays = async () => String(await this.rt.engine?.x?.ax?.("Maps").catch(() => "") ?? "");
      if (placed) {
        const before = await mapsSays(); // first the place is looked up in Maps, then the ways there: both are to be seen
        await this.queued(() => withRules(this.rules, () => openApp(by, { front: true, file: `https://maps.apple.com/?q=${encodeURIComponent(new URL(way.url).searchParams.get("daddr"))}` })), { reset: false, exclusive: true, label: `${CLIENT} open place (foreground)` }).catch(() => {});
        // The card of the place has to be there before the ways are asked for: it came late and lay over them (Vienna, 28 Dec 2026).
        await cardThere(mapsSays, before);
        await new Promise((r) => setTimeout(r, PLACE_MS));
      }
      await this.queued(() => withRules(this.rules, () => openApp(by, { front: (stageOf(this).on && !hands.apart) || front, file })), { reset: false, exclusive: true, label: `${CLIENT} open file (foreground)` });
      if (way && placed) { // the card of the place may come late and lie over the ways (Vienna, 28 Dec 2026): the address once more then
        const from = Date.now(), there = async () => { const ax = await mapsSays(); return !ax || (/WaypointNameText/.test(ax) && !cardOf(ax)); };
        let seen = false;
        while (!(seen = await there()) && Date.now() - from < COVERED_MS) await new Promise((r) => setTimeout(r, 150));
        if (!seen) await this.queued(() => withRules(this.rules, () => openApp(by, { front: !hands.apart, file })), { reset: false, exclusive: true, label: `${CLIENT} open file (foreground)` });
      }
      const ways = way && await readRoute(way, { engine: this.rt.engine, cfg: this.rt.cfg, log: this.rt.log, signal, onStep: (e) => this.stepped?.(e) });
      if (ways?.startsWith("Maps found no way")) return text(`error: ${ways}`, true);
      if (ways) return text(`ok: ${ways}`);
      if (appOfAddress(file)) return text(`ok: ${by} was given the address and shows it: look at ${by} next for what it says`); // no window carries an address as its title
      const said = shownWords(by, file, await fileShown(this.rt.engine?.x, by, file));
      return text(said, said.startsWith("error"));
    }
    const stage = stageOf(this);
    front = await stage.bring(front);
    const web = webTarget(String(app), { url, search });
    if (web?.error) return text(`error: ${web.error}`, true);
    if (web) {
      const said = await this.queued(() => openWeb(String(app), web, { signal, x: this.rt.engine?.x, ...stage.web(app) }), { reset: false, exclusive: true, label: `${CLIENT} open_app ${app} ${web.url} (foreground)` });
      return text(said + (said.startsWith("ok") ? await afterOpen(this.rt, String(app), { said: this.said }) : ""), said.startsWith("error"));
    }
    stage.is(app);
    const x = this.rt.engine?.x;
    let cloud = null; // the app that plays this game, where the game has none of its own
    await this.queued(async () => {
      let raised = false;
      if (front && x?.raise) { try { raised = await x.raise(String(app)); } catch (e) { this.rt.log?.(`open_app: raise ${app}: ${e.message}`); } }
      if (!raised) await withRules(this.rules, () => openApp(String(app), { front: !!front })).catch(async (e) => {
        cloud = cloudAppFor(app);
        if (!cloud) throw e;
        await withRules(this.rules, () => openApp(cloud, { front: true }));
      });
    }, { reset: false, ...(front ? { exclusive: true } : { app: String(app) }), label: `${CLIENT} open_app ${app}${front ? " (foreground)" : ""}` });
    if (cloud) { stage.is(cloud); return text(cloudNote(app)); }
    if (front && stage.on && !hands.apart) {
      const up = await surelyInFront(app, () => this.queued(() => withRules(this.rules, () => openApp(String(app), { front: true })), { reset: false, exclusive: true, label: `${CLIENT} open_app ${app} once more (foreground)` })).catch((e) => { this.rt.log?.(`open_app: look at ${app}: ${e.message}`); return { ok: null }; });
      if (up.ok === false) return text(`error: ${app} is open, but ${up.front ?? "another app"} is in front. Bring ${app} up before you say it is done.`, true);
    }
    return text(front ? `ok: ${app} is now the front app` : `ok: ${app} is running in the background`);
  }

  async settings() {
    await this.queued(() => openSettings(), { reset: false, exclusive: true, label: `${CLIENT} open_settings (foreground)` });
    return text("ok: Jarvis Settings is open in front of the user");
  }

  queued(fn, opts) { return this.rt.run ? this.rt.run(fn, opts) : fn(); }

  async resize(args) {
    const note = await resizeBar(args);
    return text(note, note.startsWith("error"));
  }

  async place(args) { const note = await placeBar(args); return text(note, note.startsWith("error")); }

  async changeSettings(args) {
    if (hasShortcutArgs(args) && !wantsShortcutChange(this.said.map((content) => ({ role: "user", content })))) {
      return text("error: shortcuts can only be changed when the user directly asks to change them in the command bar", true);
    }
    const note = await changeSettings(args);
    return text(note, note.startsWith("error"));
  }

  productDocs(args) {
    const note = lookupProductDocs(args);
    return text(note, note.startsWith("error"));
  }

  async forwardPoints(args) {
    const note = await forwardPoints(this.rt.points, args);
    return text(note, note.startsWith("error"));
  }

  async markScreen(args) {
    const note = await markScreen({ args, context: this.context, emit: this.emit, points: this.rt.points });
    return text(note, note.startsWith("error"));
  }

  remember(name, args, note) {
    if (!args.app) return;
    if (name === "observe" && !note.startsWith("jarvis")) this.latest.set(args.app, note);
    if (name === "act") {
      try { const s = JSON.parse(note).state; if (s) this.latest.set(args.app, s); } catch { /* error text */ }
    }
  }

  // Step event in global screen points, with the attached channel agent's name; a plan of
  // act_together adds its cursor name, so each plan has its own cursor on screen.
  stepped(step, cursor) { this.onStep(step, cursor).catch(() => {}); } // told alongside: no step waits for being shown
  async onStep(step, cursor) {
    this.stages.step();
    const ev = await resolveStep(this.rt.engine.x, this.latest.get(step.app), step);
    const raw = this.hub.label();
    this.emit({ ...ev, agent: cursor ? `${agentName(raw)} · ${cursor}` : agentName(raw), agent_id: `channel:${raw}${cursor ? `#${cursor}` : ""}` });
  }
}
