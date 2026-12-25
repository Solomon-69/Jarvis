// Spoken feedback outside live video: when the app asked for voice (POST /agent `speak`), the lines narrate.js chooses
// (an acknowledgement, a progress line, the answer cut for speech) are spoken in the picked catalog voice
// (voiceconf.js) on this Mac: by the natural voices once they are downloaded (voice/natural.js, sentence by sentence, so the
// first words come at once), else by macOS's own synthesizer (mac-voice.js). Nothing is sent anywhere. The audio
// reaches the app as the same `voice` events a live planner's own voice uses (voiceout.js), one generation per line,
// so playing, barge-in, echo filter and mute are the same. When a line cannot be synthesized the run stays silent
// and the app is told once ({type: "voice", run_id, error}).

import { Narrator, briefAnswer } from "./narrate.js";
import { macVoice, voiceOf } from "./voiceconf.js";
import { synthesize, RATE } from "./mac-voice.js";
import { pieces } from "../voice/natural.js";

const MAX_CHARS = 600;
const CHUNK_BYTES = RATE; // half a second of PCM16 per event
const isChinese = (text) => /[\u3400-\u9fff]/.test(text);
const SAMPLE = { en: "Hello, this is how I sound.", zh: "你好，这就是我的声音。" };

export class SpokenLines {
  // runs: the RunManager (rt.cfg.agent.voice, voice: VoiceOut, runs); synth is injected by tests.
  constructor(runs, { synth = synthesize, log = () => {} } = {}) {
    Object.assign(this, { runs, synth, log });
    this.queues = new Map(); // run id -> promise of the line being spoken
    this.told = new Set(); // runs whose apps were told the voice is unavailable
    this.narrator = new Narrator((ev) => this.say(ev.run_id, ev.text), { instructionOf: (id) => this.runs.runs.get(id)?.instruction });
  }

  /** A run speaks here when the app asked for voice and its planner has no voice of its own. */
  wants(id) {
    const run = this.runs.runs.get(id);
    return !!run?.speak && !run.live;
  }

  /** Every published event: the narrator picks the lines; a final event speaks the answer. */
  observe(ev) {
    if (!ev?.run_id || !this.wants(ev.run_id)) return;
    if (ev.type === "final" && typeof ev.text === "string") this.say(ev.run_id, briefAnswer(ev.text));
    this.narrator.observe(ev);
  }

  /** Queues one line of a run: lines are spoken in order, each as its own generation. */
  say(run, text, { gen = null } = {}) {
    const line = String(text ?? "").trim().slice(0, MAX_CHARS);
    if (!run || !line) return Promise.resolve();
    const next = (this.queues.get(run) ?? Promise.resolve()).then(() => this.speak(run, line, { gen })).catch((e) => this.log(`tts: ${e.message}`));
    this.queues.set(run, next);
    if (this.queues.size > 20) this.queues.delete(this.queues.keys().next().value);
    return next;
  }

  /** A live run's generation that came with words and no audio (voiceout.js): spoken here when the app wants voice. */
  unvoiced(run, text, gen) {
    if (!this.runs.runs.get(run)?.speak) return Promise.resolve();
    this.log(`tts: run ${run} live answer had no audio; speaking its words`);
    return this.say(run, text, { gen });
  }

  // `gen`: a live generation's number to speak under (its words were already cast); else a line of its own.
  async speak(run, text, { gen = null } = {}) {
    const out = this.runs.voice;
    const fill = gen != null;
    if (fill && out?.isFlushed?.(run, gen)) return;
    if (!fill && out?.wouldRepeat?.(run, text)) return;
    const picked = this.runs.rt?.cfg?.agent?.voice;
    const natural = this.natural?.speaks(text) ? this.natural : null, t0 = Date.now();
    let bytes = 0, first = 0;
    for (const part of natural ? pieces(text) : [text]) {
      let pcm;
      try { pcm = await this.make(part, picked, natural); } catch (e) {
        this.log(`tts: ${e.message}`);
        return bytes ? undefined : this.unavailable(run, "speech_failed");
      }
      if (fill && out.isFlushed?.(run, gen)) return;
      if (this.runs.runs.get(run)?.stopped) return;
      if (!fill && !bytes) out.hearRun(run, { serverContent: { outputTranscription: { text } } });
      first ||= Date.now() - t0;
      for (let at = 0; at < pcm.length; at += CHUNK_BYTES) {
        const data = pcm.subarray(at, at + CHUNK_BYTES).toString("base64");
        if (fill) out.fill(run, gen, data, RATE);
        else out.hearRun(run, { serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: `audio/pcm;rate=${RATE}`, data } }] } } });
      }
      bytes += pcm.length;
    }
    if (!fill) out.hearRun(run, { serverContent: { turnComplete: true } });
    this.log(`tts: run ${run} spoke ${Math.round((bytes / (RATE * 2)) * 10) / 10} s on this Mac, first sound after ${first} ms${natural ? ", natural voice" : ""}`);
  }

  /** One line as samples: the natural voice, or the Mac's own when that fails. */
  async make(text, picked, natural) {
    if (natural) try { return await natural.synthesize(text, { name: voiceOf(picked?.name)?.id, pace: picked?.pace, lang: "en" }); } catch (e) { this.log(`tts: natural voice: ${e.message}`); }
    return this.synth(text, { voice: macVoice(picked, isChinese(text)), pace: picked?.pace ?? "normal" });
  }

  /** The Settings picker's sample of a voice: {audio: base64 PCM16 24 kHz, rate} or {error}. */
  async preview(voice, lang = "en") {
    const zh = String(lang).startsWith("zh");
    try {
      const pcm = await this.make(zh ? SAMPLE.zh : SAMPLE.en, { name: voice }, !zh && this.natural?.installed() ? this.natural : null);
      return { audio: Buffer.from(pcm).toString("base64"), rate: RATE };
    } catch (e) {
      this.log(`tts: preview: ${e.message}`);
      return { error: "speech_failed" };
    }
  }

  // Silent, and the app is told once per run why.
  unavailable(run, reason) {
    if (this.told.has(run)) return;
    this.told.add(run);
    if (this.told.size > 50) this.told.delete(this.told.values().next().value);
    this.log(`tts: run ${run} silent (${reason})`);
    this.runs.cast({ type: "voice", run_id: run, error: reason });
  }
}
