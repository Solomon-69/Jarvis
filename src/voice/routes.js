// HTTP routes for local voice models, used by Settings > Voice and the command bar on macOS and Windows:
//   GET  /voice/models                      runtime, models, their install state and download progress
//   POST /voice/models/install  {id}        download (the runtime too, the first time); returns at once
//   POST /voice/models/cancel   {id}        stop a download
//   POST /voice/models/remove   {id}        delete a downloaded model, forget an added one
//   POST /voice/models/add      {name, url, sha256?} | {name, path}   add a model by link or folder
//   POST /voice/models/load     {id}        load the model now, so the first take starts without a wait
//   GET  /voice/natural, POST /voice/natural/{install,cancel,remove}   the natural spoken voices (natural.js)
//   WS   /voice/stream?model=<id>           binary frames: Float32 LE samples, 16 kHz mono; text "Done"
//                                           ends the audio. Text frames back: {text, segment, is_final,
//                                           is_eof, is_settled?} as sherpa-onnx's server sends, or {error};
//                                           {segment, is_reading}: the words up to this pause are being read.
import { isCalled, ownName, samplesOf, setOwn } from "./called.js";
import { acceptWebSocket } from "./ws.js";
import { level } from "./gate.js";
import { phrasesWithNames } from "./names.js";

// Speech onset and the first words of a take, logged once each, so the time from speaking to the first text
// and to the first action (agent/early.js) can be read from the service log.
const ONSET_LEVEL = 0.01;

async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

function json(res, code, value) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

export async function voiceRoute(req, res, url, voice) {
  try {
    if (url.pathname === "/voice/models" && req.method === "GET") return json(res, 200, voice.list());
    if (url.pathname === "/voice/natural" && req.method === "GET") return json(res, 200, voice.natural.state());
    if (req.method !== "POST") return json(res, 404, { error: "not found" });
    const act = /^\/voice\/natural\/(install|cancel|remove)$/.exec(url.pathname)?.[1];
    if (act) { voice.natural[act](); return json(res, 200, voice.natural.state()); }
    const b = await body(req);
    if (url.pathname === "/voice/called") { if (b.names && JSON.stringify([b.names, b.greeted ?? []]) !== JSON.stringify([ownName().names ?? [], ownName().greeted ?? []])) { setOwn(b); voice.tellNames(); } const text = await voice.hearOnce(samplesOf(b.pcm)); return json(res, 200, b.read === true ? { text } : { called: isCalled(text, b) }); }
    switch (url.pathname) {
      case "/voice/models/install": voice.install(b.id); break;
      case "/voice/models/cancel": voice.cancel(b.id); break;
      case "/voice/models/remove": voice.remove(b.id); break;
      case "/voice/models/add": return json(res, 200, { id: voice.add(b), ...voice.list() });
      case "/voice/models/load": await voice.ready(b.id); break;
      default: return json(res, 404, { error: "not found" });
    }
    return json(res, 200, voice.list());
  } catch (e) {
    return json(res, 400, { error: e.message });
  }
}

/** The HTTP server's "upgrade" handler for /voice/stream. Returns false for any other path. */
export function voiceUpgrade(req, socket, url, voice, log = () => {}) {
  if (url.pathname !== "/voice/stream") return false;
  const ws = acceptWebSocket(req, socket);
  if (!ws) return true;
  const id = url.searchParams.get("model") ?? "";
  let stream = null, closed = false, onset = 0, worded = false;
  const pending = [];
  const opened = Date.now();
  ws.on("close", () => { closed = true; stream?.close(); });
  ws.on("message", (m) => {
    if (typeof m === "string") {
      const taken = /^Taken (\d+)(?: (\d+))?$/.exec(m.trim());
      if (taken) { stream?.taken?.(Number(taken[1]), taken[2] ? Number(taken[2]) : undefined); return; }
      if (m.trim() === "Done") stream ? stream.done() : pending.push("Done");
      return;
    }
    // A Float32Array over a copy: frames are not 4-byte aligned in the receive buffer.
    const samples = new Float32Array(new Uint8Array(m).buffer, 0, m.length >> 2);
    if (!onset && level(samples) > ONSET_LEVEL) { onset = Date.now(); log(`voice: speech began on ${id || "?"} ${onset - opened} ms into the take`); }
    stream ? stream.feed(samples) : pending.push(samples);
  });
  url.searchParams.set("phrases", phrasesWithNames(url.searchParams.get("phrases"))); // app and site names (names.js)
  const open = (cb) => voice.open(id, cb, { hotwords: url.searchParams.get("phrases") ?? "" });
  open((r) => {
    if (r.type === "error") { ws.send(JSON.stringify({ error: r.message })); ws.close(); return; }
    if (r.type === "notice") { ws.send(JSON.stringify({ notice: r.message, model: r.model })); return; }
    if (r.is_reading) return void ws.send(JSON.stringify({ segment: r.segment, is_reading: true }));
    if (!worded && r.text && r.text !== "…") { worded = true; log(`voice: first words on ${id || "?"} ${onset ? Date.now() - onset : "?"} ms after speech began`); }
    ws.send(JSON.stringify({ text: r.text, segment: r.segment, is_final: r.is_final, is_eof: r.is_eof, ...(r.is_settled && { is_settled: true, count: r.count, at: r.at, ...(r.others && { others: true }) }) }));
    if (r.is_eof) ws.close();
  }).then((s) => {
    if (closed) { s.close(); return; }
    stream = s;
    for (const p of pending.splice(0)) p === "Done" ? s.done() : s.feed(p);
  }, (e) => {
    log(`voice: stream on ${id} refused: ${e.message}`);
    ws.send(JSON.stringify({ error: e.message }));
    ws.close();
  });
  return true;
}
