// HTTP routes of the built-in agent, for the HUD:
//   POST /agent        {instruction, provider?, max_turns?, context?, thread?} -> {run_id, thread_id}
//                      thread "continue" (default) joins the current thread unless it has been idle
//                      for 15 min; "new" starts one. A run in progress is stopped first.
//   POST /agent/steer  {run_id?, text, context?}            -> {run_id, thread_id}  (a finished run
//                      continues: the text starts a new run on the same thread)
//   POST /agent/stop   {run_id?}                            -> {run_id, stopped}
//   POST /agent/intent {text, rewrite?, vocabulary?, ptt?}  -> {instruction, reason, by, text?}  (is a
//                      voice take meant for the agent? with rewrite, also the take cleaned up; never starts a run)
//                      spoken?: [what the app said aloud lately]: a take that is its echo is left out (by "echo");
//                      "别说话了"-style commands answer {by: "command", voice_feedback} (voicecmd.js);
//                      commands_only: only that check, no model (push-to-talk)
//   GET  /events voice events {type: "voice", run_id, gen, audio | text | flush}: a live-video planner's own voice,
//                sent live with no id and never replayed (voiceout.js)
//   GET  /agent/voice  the live model's voice {name, pace, paces, voices: [{name, style}], all} (voiceconf.js);
//   POST /agent/voice  {name?, pace?} stores them in config.json agent.voice, from the next task
//   POST /agent/early  {take, text, drop?}                 -> {app}  (a voice take's text so far: an "open X" at its head
//                      is started now, before the take ends; drop takes the action back: early.js); a text that is
//                      the apps' own spoken feedback of the last 15 s is left out ({app: null, echo: true})
//   POST /agent/memory/reset {}                             -> {reset: true}  (clears agent-memory.json,
//                      the thread and its observations)
//   GET  /agent/thread  -> {thread_id, observations, current_task, raw_messages (count), observed_until, ...}
//   context: what the HUD saw when the user started speaking or typing, every field optional:
//     {pointer: {x, y}, app, app_name, window_title, element: {role, label, value}} (screen points,
//     top-left origin on the main display); rendered as one line before the user's words.
//   POST /agent/task   {instruction, apps, max_turns?, max_seconds?, approve?, approval_seconds?} -> {run_id}
//                      a task from another app (tasks.js, docs/agent-task.md): 409 while any run is in progress
//   GET  /agent/task?run_id=  -> {run_id, state, text, turns, pending: [approval], steps}
//   POST /agent/task/approve {run_id, approval_id, allow, reason?} -> {run_id, approval_id, allow}
//   WS   /agent/audio  raw microphone audio (PCM16, 16 kHz) straight to the executing agent: audio.js
//   GET  /events       SSE; each `data:` line is one JSON event with `type` and `run_id`.
//                      Replays kept events after Last-Event-ID (or ?after=); without one, replays the
//                      events of ?run_id= or of the run in progress, so a HUD that subscribes just
//                      after POST /agent misses nothing. Then streams live, with a ping every 15 s.
// A run that would plan on a hosted model while the macOS helper lacks Accessibility or Screen Recording is
// refused before any model call: 409 {error, code: "permission", missing: [...]} (permgate.js).
// These endpoints drive the desktop, so browsers are refused: any request with an Origin header,
// and POSTs that are not application/json (no CORS-simple form posts).

import { besideRun, instantPlan } from "./instant.js";
import { besideTask, longNow } from "./long.js";
import { fromClaude } from "../claude-caller.js";
import { remembered, setRemembered } from "./native-tools/remember.js";
import { onlyBegun } from "./intent.js";
import { soundsLike } from "./own-sound.js";
import { askAhead } from "./aside.js";
import { windDown } from "./wind-down.js";
import { hearNames } from "./native-tools/press-here.js";
import { liveOn } from "./live/index.js";
import { darwinApps } from "./early-apps.js";
import { connectOnshape } from "../onshape/tool.js";
import { readAhead } from "../fast/brief.js";
import { hearApp } from "./native-tools/app-web.js";
import { assertCanRun } from "./permgate.js";
import { withPointShots } from "../point/context.js";
import { isEcho, preVerdict, stripEcho, ECHO_MS } from "./voicecmd.js";
import { withBuiltinNames } from "../voice/names.js";
import { needsRewrite } from "../voice/rewrite-need.js";
import { voiceName, voiceState } from "./voiceconf.js";
import { agentSettings, saveAgentSettings } from "./settings.js";
import { resolveShortcutReply } from "./shortcuts.js";

const json = (res, code, v) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const s = Buffer.concat(chunks).toString("utf8");
  return s ? JSON.parse(s) : {};
}

const NOW_MS = 600; // it is speaking, or was until a moment ago

/** A task that Claude started, a test of it too: the app is orange until it is over (claude-control.js). */
async function byClaude(runs, run, req) {
  if (await fromClaude(req).catch(() => false) && !run.result) runs.rt?.claude?.task?.(run.id);
}

export async function agentRoute(req, res, url, runs) {
  if (req.headers.origin) return json(res, 403, { error: "browser requests are not accepted" });
  if (req.method === "GET" && url.pathname === "/events") return events(req, res, url, runs);
  if (req.method === "GET" && url.pathname === "/agent/thread") return json(res, 200, runs.threadInfo());
  if (req.method === "GET" && url.pathname === "/agent/rules") return json(res, 200, { rules: remembered() });
  if (req.method === "GET" && url.pathname === "/agent/decider") return json(res, 200, runs.deciderInfo());
  if (req.method === "GET" && url.pathname === "/agent/voice") {
    return json(res, 200, voiceState(agentSettings(runs.rt)));
  }
  if (req.method === "GET" && url.pathname === "/agent/task") {
    const task = runs.tasks.read(url.searchParams.get("run_id"));
    return task ? json(res, 200, task) : json(res, 404, { error: "no such task" });
  }
  if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
  if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return json(res, 415, { error: "content-type must be application/json" });
  let body;
  try { body = await readJson(req); } catch { return json(res, 400, { error: "body is not JSON" }); }
  try {
    if (url.pathname === "/agent") {
      if (body.thread !== undefined && body.thread !== "continue" && body.thread !== "new") throw new Error('thread must be "continue" or "new"');
      const gate = await assertCanRun(runs, body.provider, undefined, body.instruction);
      const [shots, lookedUp] = await Promise.all([withPointShots(runs.rt?.points, body.instruction, body.context, runs.rt?.log), body.provider ? null : runs.lookahead.take(body.instruction)]);
      const context = lookedUp ? { ...shots, lookedUp } : shots;
      // A game that Jarvis plays has the floor: a question beside it does not end it, and what else comes pauses it first (long.js).
      const beside = body.provider ? null : longNow(runs) ? await runs.said(runs.active.id, body.instruction, context)
        : besideTask(runs, body.instruction, context, { plan: (t) => instantPlan(t, { owner: runs.rt.cfg?.agent?.github }), aside: besideRun });
      if (beside) return json(res, 200, { run_id: beside.id, thread_id: beside.threadId });
      const run = runs.start(body.instruction, { provider: body.provider, maxTurns: body.max_turns, context, thread: body.thread, speak: body.speak === true, shortcutOnly: !!gate?.shortcutOnly, missingPermissions: gate?.missing ?? null });
      if (body.heard_ms > 0) { if (run.stages) run.stages.heard = Math.round(body.heard_ms); runs.rt.log?.(`voice: asked ${Math.round(body.heard_ms)} ms after the last word`); }
      await byClaude(runs, run, req); // before the answer: a script that has it hangs up, and nobody is there to be looked at
      return json(res, 200, { run_id: run.id, thread_id: run.threadId });
    }
    if (url.pathname === "/agent/task") {
      const client = String(req.headers["x-jarvis-client"] ?? "").trim().slice(0, 60) || "another app";
      await assertCanRun(runs);
      const run = runs.tasks.start(body, client);
      await byClaude(runs, run, req); // before the answer: a script that has it hangs up, and nobody is there to be looked at
      return json(res, 200, { run_id: run.id });
    }
    if (url.pathname === "/agent/task/approve") {
      const done = runs.tasks.approve(body);
      return done ? json(res, 200, done) : json(res, 404, { error: "no such approval" });
    }
    if (url.pathname === "/agent/steer") {
      await assertCanRun(runs, runs.runs.get(body.run_id)?.provider);
      const context = await withPointShots(runs.rt?.points, body.text, body.context, runs.rt?.log);
      const run = await runs.said(body.run_id, body.text, context);
      return run ? json(res, 200, { run_id: run.id, thread_id: run.threadId }) : json(res, 404, { error: "no such run" });
    }
    if (url.pathname === "/agent/stop") {
      const run = runs.stop(body.run_id);
      return run ? json(res, 200, { run_id: run.id, stopped: true }) : json(res, 404, { error: "no such run" });
    }
    if (url.pathname === "/agent/rules") { const r = setRemembered(body.rules); return json(res, r.error ? 400 : 200, r); }
    if (url.pathname === "/agent/onshape") return json(res, 200, await connectOnshape(body));
    if (url.pathname === "/agent/clear-stage") return json(res, 200, { on: saveAgentSettings(runs.rt, { clearStage: body.on !== false })?.clearStage !== false });
    if (url.pathname === "/agent/app-limit") return json(res, 200, { most: saveAgentSettings(runs.rt, { appLimit: Number(body.most) || 0 })?.appLimit ?? 0 });
    if (url.pathname === "/agent/wind-down") return json(res, 200, windDown(runs)); // "stop listening"
    if (url.pathname === "/agent/sound") { // {heard: "clap"} from the app's ear, {stop: true}, or nothing: what to listen for
      const did = body.heard ? runs.rt.sounds?.heard(String(body.heard)) ?? null : body.stop ? runs.rt.sounds?.drop() : null;
      if (body.heard) runs.rt.log?.(`sound ${body.heard}${did ? `: ${did.slice(0, 60)}` : ": nothing to do"}`);
      return json(res, 200, { did, rules: runs.rt.sounds?.list() ?? [] });
    }
    if (url.pathname === "/agent/early") {
      if (body.text) runs.latency.heard();
      if (typeof body.speak === "boolean") runs.voiceWanted = body.speak; // a task begun while they still talk answers aloud too (live/index.js)
      if (body.text && body.speak) runs.lines?.warm();
      if (body.drop) { runs.lookahead.drop(body.take); runs.clauses.drop(body.take); runs.live.drop(String(body.take ?? "")); await runs.early.undo(body.take, "the take was dropped"); return json(res, 200, { app: null }); }
      // A partial that is the computer's own spoken feedback ("好的，正在打开相册") never starts an early action. A take
      // that already started one is always passed on, so its later text can still settle or undo it.
      if (typeof body.text === "string" && !runs.early.takes?.has(String(body.take ?? "")) && isEcho(body.text, runs.voicedLately(), runs.active?.said ?? [])) return json(res, 200, { app: null, echo: true });
      // While it speaks, words that sound like what it is saying wait: nothing is done early for them (own-sound.js).
      if (typeof body.text === "string" && !runs.early.takes?.has(String(body.take ?? "")) && runs.voicedLately(NOW_MS).some((line) => soundsLike(body.text, line, { begun: true }))) return json(res, 200, { app: null, echo: true });
      if (typeof body.text === "string" && body.first === false && runs.room.leavesOut(body.text)) { runs.live.drop(String(body.take ?? "")); return json(res, 200, { app: null }); } // what was begun of it is taken back
      if (typeof body.text === "string" && liveOn(runs)) {
        runs.wake(); runs.lookahead.heard(body.take, body.text); hearNames(runs.rt, body.text); hearApp(body.text, runs.rt.cfg?.agent?.github, darwinApps());
        if (body.text.split(" ").length > 4) readAhead(runs.rt);
        if (body.quiet && !body.final) askAhead(runs, body.text);
        runs.live.heard(String(body.take ?? ""), body.text, { first: body.first !== false, final: !!body.final, quiet: !!body.quiet });
        return json(res, 200, { app: null });
      }
      if (typeof body.text === "string") { runs.wake(); runs.lookahead.heard(body.take, body.text); runs.clauses.heard(body.take, body.text); if (process.platform === "darwin") hearApp(body.text, runs.rt.cfg?.agent?.github, darwinApps()); }
      const done = typeof body.text === "string" ? await runs.early.heard(body.take, body.text) : null;
      return json(res, 200, { app: done?.app ?? null });
    }
    if (url.pathname === "/agent/intent") {
      if (typeof body.text !== "string") throw new Error("text is required");
      const vocabulary = withBuiltinNames(Array.isArray(body.vocabulary) ? body.vocabulary.filter((w) => typeof w === "string") : []); // names.js
      // Spoken feedback's echo and its voice commands are answered without a model (voicecmd.js).
      // The app's lines (a 5 s window after they play) and the service's own (ECHO_MS after their audio ends): a final take
      // can arrive 6-9 s after the speech that made it (Mars Voice waits for quiet), when the app has let the line go.
      const spoken = [...(Array.isArray(body.spoken) ? body.spoken.filter((w) => typeof w === "string").slice(-6) : []), ...runs.voicedLately(ECHO_MS)];
      const said = runs.active?.said ?? [];
      // Its own voice mixed into the user's words is cut out first; the apps send the returned text (voicecmd.js stripEcho).
      const text = spoken.length ? stripEcho(body.text, spoken, said) : body.text;
      if (!text.trim()) { runs.rt.log?.("agent intent ignored by echo"); return json(res, 200, { instruction: false, reason: "the computer's own voice", by: "echo" }); }
      if (text !== body.text.trim()) runs.rt.log?.(`agent intent cut its own voice out of the take (${body.text.length} -> ${text.length} chars)`);
      const pre = preVerdict(text, { spoken: spoken.length ? spoken : null, said, over: body.over_voice === true });
      if (pre) { runs.rt.log?.(`agent intent ignored by ${pre.by}`); return json(res, 200, pre); }
      const cut = text !== body.text.trim() ? { text } : {};
      if (body.strict !== true) runs.room.called();
      else if (runs.room.leavesOut(text)) { runs.live?.unsaid(text); runs.room.overheard(text); runs.rt.log?.("agent intent ignored by room"); return json(res, 200, { instruction: false, reason: "others are talking", by: "room", room: true }); }
      if (body.strict !== true) runs.rt.voice?.meant?.(body.text); // called by its name: whose voice this conversation belongs to (voice/whose.js)
      if (body.ptt !== true && onlyBegun(text)) { runs.live?.unsaid(text); runs.rt.log?.("agent intent: only the beginning, the next words belong to it"); return json(res, 200, { instruction: false, reason: "only the beginning of a request", by: "words", goes_on: true }); }
      if (body.commands_only === true) return json(res, 200, { instruction: true, reason: "not a voice command", by: "command", ...cut });
      // Push-to-talk (ptt): meant for the agent; the rewrite runs only when the take may hold a misheard word (rewrite-need.js).
      if (body.ptt === true && body.rewrite === true && !needsRewrite(text, vocabulary)) { runs.rt.log?.("agent intent instruction by ptt 0ms"); return json(res, 200, { instruction: true, reason: "push-to-talk, nothing to correct", by: "ptt", text: text.trim() }); }
      const verdict = await runs.intent(text, { rewrite: body.rewrite === true, vocabulary, strict: body.strict === true });
      if (body.strict === true && verdict?.instruction) runs.room.taken();
      if (verdict?.instruction && verdict.reason !== "said during a task") runs.rt.voice?.meant?.(body.text);
      if (body.strict === true && verdict?.instruction === false) { runs.room.overheard(text); if (runs.room.over) return json(res, 200, { ...verdict, room: true }); }
      return json(res, 200, verdict?.instruction && !verdict.text ? { ...verdict, ...cut } : verdict);
    }
    if (url.pathname === "/agent/claude") { // {on}: the hidden Claude Code session as the decider, or not
      saveAgentSettings(runs.rt, { claudeHidden: body.on === true, ...(body.on === true && { decider: "auto" }) });
      await runs.agents?.sync();
      return json(res, 200, { claude: runs.claude?.state ?? "off" });
    }
    if (url.pathname === "/agent/connect") { // {agent: "claude" | "codex" | "gemini" | ""}: the agent kept out of sight as the decider
      const id = String(body.agent ?? "");
      saveAgentSettings(runs.rt, { ...(id === "claude" ? { claudeHidden: true } : { claudeHidden: false, hiddenAgent: id }), ...(id && { decider: "auto" }) });
      await runs.agents?.sync();
      return json(res, 200, { state: runs.agents?.get(id)?.state ?? "off", agents: runs.agents?.states() ?? {} });
    }
    if (url.pathname === "/agent/decider") {
      return json(res, 200, runs.setDecider(body));
    }
    if (url.pathname === "/agent/voice/preview") { // the Settings picker's sample: {audio, rate} or {error}
      const voice = voiceName(body.name);
      return voice ? json(res, 200, await runs.lines.preview(voice, String(body.lang ?? "en"))) : json(res, 400, { error: "unknown voice" });
    }
    if (url.pathname === "/agent/voice") return json(res, 200, voiceState(saveAgentSettings(runs.rt, { voice: Object.fromEntries(["name", "pace"].filter((k) => body[k] !== undefined).map((k) => [k, body[k]])) })));
    if (url.pathname === "/agent/shortcut-reply") return json(res, 200, { ok: resolveShortcutReply(body) });
    if (url.pathname === "/agent/memory/reset") {
      runs.resetMemory();
      return json(res, 200, { reset: true });
    }
    if (url.pathname === "/agent/runs") {
      return json(res, 200, { runs: [...runs.runs.values()].map((r) => ({ run_id: r.id, instruction: r.instruction, result: r.result ?? null })) });
    }
  } catch (e) {
    return json(res, e.status ?? 400, { error: e.message, ...e.extra });
  }
  return json(res, 404, { error: "not found" });
}

function events(req, res, url, runs) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", "x-accel-buffering": "no" });
  res.write(": jarvis events\n\n");
  const raw = req.headers["last-event-id"] ?? url.searchParams.get("after");
  const only = url.searchParams.get("run_id");
  let after = raw != null && raw !== "" ? Number(raw) : NaN;
  if (Number.isFinite(after) && after > runs.seq) after = NaN;
  if (!Number.isFinite(after)) {
    const id = only ?? runs.active?.id ?? null;
    const first = id ? runs.events.find((e) => e.run_id === id) : null;
    after = first ? first.seq - 1 : runs.seq;
  }
  let live = false; // who controls the Mac is news only while it happens: old changes are not told again
  const send = (ev) => {
    if ((only && ev.run_id !== only) || (ev.type === "control" && !live)) return;
    const { seq, ...rest } = ev;
    res.write(`${seq === undefined ? "" : `id: ${seq}\n`}data: ${JSON.stringify(rest)}\n\n`);
  };
  const off = runs.subscribe(send, after);
  live = true;
  const offVoice = runs.listenVoice?.((ev) => { if (!only || ev.run_id === only) res.write(`data: ${JSON.stringify(ev)}\n\n`); }, raw == null || raw === "");
  if (!only && runs.rt?.claude?.on) res.write(`data: ${JSON.stringify({ type: "control", on: true })}\n\n`); // an app that lost the stream in the middle of Claude's work
  const beat = setInterval(() => res.write(": ping\n\n"), 15000);
  req.on("close", () => { clearInterval(beat); off(); offVoice?.(); });
}
