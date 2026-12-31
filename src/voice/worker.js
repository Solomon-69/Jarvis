// The voice worker: a child process of the service that loads the sherpa-onnx Node addon and one local
// model, and recognises every open stream. A crash in native code ends this process, never the service.
// Messages from the parent (process.send, advanced serialization so audio arrives as a Float32Array):
//   { type: "load", runtime, mode, modelConfig, vad, numThreads } -> { type: "ready" } | { type: "error", message }
//   { type: "open", sid }  { type: "audio", sid, samples }  { type: "done", sid }  { type: "close", sid }
// Results, in the shape of sherpa-onnx's own websocket server:
//   { type: "result", sid, text, segment, is_final, is_eof }
// Online (streaming) models: partials as the words come, is_final at the model's endpoint (a pause).
// Offline models (Whisper, SenseVoice, Parakeet) read the utterance so far again and again (spoken.js): partials as the words come,
// is_settled at the first quiet, is_final when it lasts. {type: "taken", sid, segment}: the app acted on the settled words.
import { haltsNow } from "../agent/halt.js";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Ear } from "./neural.js";
import { Spoken } from "./spoken.js";
import { Known, Whose } from "./whose.js";
import { isCalled, setOwn, nameRight } from "./called.js";
import { END, LONG, withEnd } from "./tail.js";

const SAMPLE_RATE = 16000;
const VAD_WINDOW = 512;
let ear = null, sherpa = null, recognizer = null, mode = "online", vadConfig = null;
const streams = new Map(), known = new Known(); // voices of earlier conversations, in memory only
let talking = null; // the stream opened last

function send(msg) { process.send?.(msg); }

/** Resolves when words can be read. */
async function load({ runtime, mode: m = "online", modelConfig, vad, numThreads = 2, ear: bin }) {
  const require = createRequire(join(runtime, "node_modules", "jarvis-voice.cjs"));
  sherpa = require("sherpa-onnx-node");
  mode = m;
  const common = { featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 }, modelConfig: { ...modelConfig, numThreads, provider: "cpu", debug: 0 },
    decodingMethod: "greedy_search" };
  if (mode === "offline") {
    if (modelConfig.neural) {
      const start = () => {
        const e = (ear = new Ear({ bin, dir: modelConfig.neural }));
        e.child.once("exit", () => { if (ear === e) setTimeout(start, 500); }); // it comes back by itself; the words of that moment are read again
        return e.ready;
      };
      await start();
    } else recognizer = new sherpa.OfflineRecognizer(common);
    // The detector lets go of a voice 0.1 s after its last sound; what that means is decided in spoken.js.
    vadConfig = { sileroVad: { model: vad, threshold: 0.5, minSilenceDuration: 0.1, minSpeechDuration: 0.1, maxSpeechDuration: 60, windowSize: VAD_WINDOW },
      sampleRate: SAMPLE_RATE, numThreads: 1, provider: "cpu", debug: 0 };
    return;
  }
  recognizer = new sherpa.OnlineRecognizer({ ...common, enableEndpoint: true,
    // A pause of 1 s after speech ends the utterance; 2.4 s of nothing at all ends an empty one.
    rule1MinTrailingSilence: 2.4, rule2MinTrailingSilence: 1.0, rule3MinUtteranceLength: 20 });
}

function result(sid, s, text, isFinal, eof = false) {
  send({ type: "result", sid, text, segment: s.segment, is_final: isFinal, is_eof: eof });
}

// MARK: online

function stepOnline(sid, s, eof = false) {
  while (recognizer.isReady(s.stream)) recognizer.decode(s.stream);
  const text = recognizer.getResult(s.stream).text.trim();
  if (eof) return result(sid, s, text, true, true);
  if (recognizer.isEndpoint(s.stream)) {
    if (text) result(sid, s, text, true);
    recognizer.reset(s.stream);
    if (text) s.segment += 1;
    s.last = "";
    return;
  }
  if (text !== s.last) { s.last = text; result(sid, s, text, false); }
}

// MARK: offline

async function readLong(samples) {
  const whole = await ear.decode(samples);
  return withEnd(whole, await ear.decode(samples.slice(-END)));
}

function decodeWhole(samples, { settled } = {}) {
  if (ear) return settled && samples.length >= LONG ? readLong(samples) : ear.decode(samples);
  const stream = recognizer.createStream();
  stream.acceptWaveform({ samples, sampleRate: SAMPLE_RATE });
  recognizer.decode(stream);
  return recognizer.getResult(stream).text;
}

/** Only the user's words: what somebody else said meanwhile is silenced first. When nothing is left, theirs count if they call Jarvis by name. */
async function decodeTheirs(whose, samples, { settled, from }) {
  const own = await whose.only(samples, from), nothingLeft = own.theirs > 0.95 && !whose.answersCall(from);
  if (nothingLeft && !settled) return "";
  let text = await decodeWhole(own.theirs > 0.95 ? samples : own.samples, { settled });
  if (settled && own.theirs > 0 && !nothingLeft && !text.trim()) { // a word too short to be told by its voice was cut away with somebody else's
    const all = await decodeWhole(samples, { settled });
    if (haltsNow(all)) { console.error("whose voice: not sure whose, but it means stop"); text = all; }
  }
  if (nothingLeft && haltsNow(text)) return text; // "wait": whoever says it, Jarvis stops (Solomon, 29 Dec 2026)
  if (nothingLeft && !Whose.named(text)) { console.error(`whose voice: ${(samples.length / SAMPLE_RATE).toFixed(1)} s of somebody else left out`); return ""; }
  if (isCalled(text)) whose.calledBy(from);
  if (settled) whose.read(text, from, from + samples.length);
  return text;
}

function openOffline(sid) {
  const s = { vad: new sherpa.Vad(vadConfig, 60), pending: new Float32Array(0), segment: 0, at: 0 };
  if (ear?.prints) s.whose = new Whose({ print: (x) => ear.print(x), known, log: (t) => console.error(`whose voice: ${t}`) });
  s.spoken = new Spoken({ reads: () => send({ type: "result", sid, segment: s.segment, is_reading: true }), decode: s.whose ? (x, how) => decodeTheirs(s.whose, x, how) : decodeWhole, ...(ear && { every: 0.12 }), ...(s.whose && { runUp: () => (s.whose.other ? 2.2 : 0.9) }), result: (text, { final = false, settled = false, count }) => {
    send({ type: "result", sid, text: nameRight(text), segment: s.segment, is_final: final, is_eof: false, is_settled: settled, count, at: s.at, ...(s.whose?.other && { others: true }) });
    if (final) s.segment += 1;
  } });
  return s;
}

function feedOffline(s, samples) {
  const all = new Float32Array(s.pending.length + samples.length);
  all.set(s.pending);
  all.set(samples, s.pending.length);
  let i = 0;
  for (; i + VAD_WINDOW <= all.length; i += VAD_WINDOW) {
    const window = all.subarray(i, i + VAD_WINDOW);
    s.at += window.length; // how much of the take has been listened to
    s.vad.acceptWaveform(window);
    while (!s.vad.isEmpty()) s.vad.pop(); // only whether there is a voice is asked of it; the audio is kept in s.spoken
    const voice = s.vad.isDetected();
    s.spoken.feed(window, s.whose ? s.whose.feed(window, voice) : voice);
  }
  s.pending = all.slice(i);
}

// MARK: messages

process.on("message", (m) => {
  try {
    const s = streams.get(m.sid);
    switch (m.type) {
      case "load":
        load(m).then(() => send({ type: "ready" }), (e) => send({ type: "error", message: e.message }));
        break;
      case "once": // a piece of sound by itself (called.js)
        Promise.resolve(ear ? ear.decode(m.samples) : "").catch(() => "").then((text) => send({ type: "once", id: m.id, text }));
        break;
      case "own":
        setOwn(m.own);
        break;
      case "names":
        ear?.names(m.list);
        break;
      case "open":
        talking = m.sid;
        streams.set(m.sid, mode === "offline"
          ? openOffline(m.sid)
          : { stream: recognizer.createStream(), segment: 0, last: "" });
        break;
      case "audio":
        if (!s) return;
        if (mode === "offline") return feedOffline(s, m.samples);
        s.stream.acceptWaveform({ samples: m.samples, sampleRate: SAMPLE_RATE });
        stepOnline(m.sid, s);
        break;
      case "taken": // the app acted on the settled words of segment m.segment
        if (s?.spoken && m.segment === s.segment) { s.segment += 1; s.spoken.taken(m.count); }
        break;
      case "meant": // these words were a request that Jarvis carries out: the voice that said them is the user's
        void streams.get(talking)?.whose?.meant(m.text);
        break;
      case "done":
        if (!s) return;
        streams.delete(m.sid);
        if (mode === "offline") {
          feedOffline(s, new Float32Array(VAD_WINDOW));
          return void s.spoken.close().then(() => result(m.sid, s, "", true, true));
        }
        // Trailing silence lets the last chunk decode before the stream ends.
        s.stream.acceptWaveform({ samples: new Float32Array(SAMPLE_RATE / 2), sampleRate: SAMPLE_RATE });
        s.stream.inputFinished();
        stepOnline(m.sid, s, true);
        break;
      case "close":
        streams.delete(m.sid);
        break;
    }
  } catch (e) {
    send({ type: "error", sid: m.sid, message: e.message });
  }
});

process.on("disconnect", () => { ear?.close(); process.exit(0); });
process.on("exit", () => ear?.close());
process.on("SIGTERM", () => process.exit(0));
