// The voice Open Skydive speaks in. One catalog serves the agent's tool, GET/POST /agent/voice and the Settings > Voice
// picker: every voice has an id, names in English, Simplified and Traditional Chinese, a gender and a style. Each is one
// of the voices macOS ships (`mac`: one for English and other Latin text, one for Chinese), spoken by mac-voice.js on
// this computer. config.json `agent.voice` = {name, pace}: `name` is a catalog id, none for the default. A live video
// planner the user set up speaks itself: Gemini Live takes `upstream` through speechConfig, Doubao its own default.
// `pace` (slow, normal, fast) sets the speaking rate. "stop talking" turns voice feedback off (voicecmd.js).

const three = (en, hans, hant = hans) => ({ en, "zh-Hans": hans, "zh-Hant": hant });
const v = (id, gender, upstream, mac, name, style) => ({ id, provider: "mac", gender, upstream, mac, name, style });
const US = (n) => `${n} (English (US))`, CN = (n) => `${n} (Chinese (China mainland))`;
/** Every voice this build knows. */
export const CATALOG = [
  v("aurora", "female", "Kore", ["Samantha", "Tingting"], three("Aurora", "极光", "極光"), three("Calm", "沉稳", "沉穩")),
  v("willow", "female", "Aoede", ["Moira", CN("Shelley")], three("Willow", "轻柳", "輕柳"), three("Gentle", "轻柔", "輕柔")),
  v("lumen", "female", "Leda", ["Karen", CN("Flo")], three("Lumen", "微光"), three("Youthful", "年轻", "年輕")),
  v("iris", "female", "Zephyr", ["Tessa", CN("Sandy")], three("Iris", "鸢尾", "鳶尾"), three("Bright", "明亮")),
  v("river", "male", "Puck", [US("Rocko"), CN("Rocko")], three("River", "溪流"), three("Lively", "活泼", "活潑")),
  v("atlas", "male", "Charon", ["Daniel", CN("Reed")], three("Atlas", "寰宇"), three("Thoughtful", "知性")),
  v("spark", "male", "Fenrir", ["Rishi", CN("Eddy")], three("Spark", "星火"), three("Warm", "热情", "熱情")),
  v("cedar", "male", "Orus", [US("Reed"), CN("Reed")], three("Cedar", "雪松"), three("Steady", "稳重", "穩重")),
];
export const offered = () => CATALOG;
export const defaultVoice = () => "aurora";

/** The macOS voice for `voice` ({name}): its Chinese one for Chinese text, else its English one. */
export function macVoice(voice, chinese = false) {
  const x = voiceOf(voice?.name) ?? voiceOf(defaultVoice());
  return x.mac[chinese ? 1 : 0];
}

export const PACES = ["slow", "normal", "fast"];
const PACE_NOTE = {
  slow: "Speak slowly and calmly, with short pauses between sentences.",
  fast: "Speak quickly: keep every sentence short and say it at a brisk pace.",
};
const GENDER = { male: /^(male|man|boy|男|男声|男聲|男生|男的)$/i, female: /^(female|woman|girl|女|女声|女聲|女生|女的)$/i };

/** The catalog entry of an id, or of a voice stored before the catalog (a Gemini speaker such as "Kore"). */
export function voiceOf(id) {
  const s = String(id ?? "").trim().toLowerCase();
  return s ? CATALOG.find((x) => x.id === s) ?? CATALOG.find((x) => x.upstream.toLowerCase() === s) ?? null : null;
}

/**
 * A catalog id for what the user or the model named: an id, a name in any language ("极光", "Atlas", "雪松的声音"),
 * a Gemini speaker ("Kore", as stored before the catalog), or a gender ("男声", "male": another offered voice of that
 * gender than `current`). "" for the default voice, null when no offered voice matches.
 */
export function voiceName(raw, current = "") {
  const s = String(raw ?? "").trim().replace(/(的)?(声音|聲音|voice)$/i, "").trim();
  if (!s || /^(default|auto|默认|默認)$/i.test(s)) return "";
  const pool = offered();
  const low = s.toLowerCase();
  const hit = pool.find((x) => x.id === low || x.upstream.toLowerCase() === low || Object.values(x.name).some((n) => n.toLowerCase() === low));
  if (hit) return hit.id;
  const gender = Object.keys(GENDER).find((g) => GENDER[g].test(s));
  if (!gender) return null;
  const now = voiceOf(current)?.id ?? defaultVoice();
  const same = pool.filter((x) => x.gender === gender);
  return (same.find((x) => x.id !== now) ?? same[0] ?? { id: null }).id;
}

/** agent.voice as stored: {name?, pace?}, or null when both are the defaults. Throws on an unknown value. */
export function cleanVoice(v = {}, current = "") {
  const name = voiceName(v.name, current);
  if (name === null) throw new Error(`voice must be one of ${offered().map((x) => `${x.id} (${x.name["zh-Hans"]})`).join(", ")}, male, female or default`);
  const pace = v.pace == null || v.pace === "" ? "normal" : String(v.pace);
  if (!PACES.includes(pace)) throw new Error(`pace must be one of ${PACES.join(", ")}`);
  const out = { ...(name && { name }), ...(pace !== "normal" && { pace }) };
  return Object.keys(out).length ? out : null;
}

/** "极光（女声，本机，沉稳）" or "Aurora (female, on this Mac, calm)"; the default voice for none. */
export function describeVoice(id, zh = true) {
  const x = voiceOf(id) ?? voiceOf(defaultVoice());
  const lang = zh ? "zh-Hans" : "en";
  const gender = zh ? (x.gender === "male" ? "男声" : "女声") : x.gender;
  const provider = zh ? "本机" : "on this Mac";
  return zh ? `${x.name[lang]}（${gender}，${provider}，${x.style[lang]}）` : `${x.name[lang]} (${gender}, ${provider}, ${x.style[lang].toLowerCase()})`;
}

/** The speechConfig for a Gemini Live setup: the picked (else the default) voice's speaker. */
export function speechConfig(voice) {
  const x = voiceOf(voice?.name) ?? voiceOf(defaultVoice());
  return { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: x.upstream } } } };
}

/** The sentence about pace added to the voice note, "" at the normal pace. */
export const paceNote = (voice) => PACE_NOTE[voice?.pace] ?? "";

/** GET /agent/voice: the voice in use (the default when none was picked) and the voices the apps list. */
export function voiceState(settings = {}) {
  let voice = null;
  try { voice = cleanVoice(settings.voice ?? {}); } catch { /* a hand edit: show the defaults */ }
  const name = voiceOf(voice?.name)?.id ?? defaultVoice();
  return {
    name, default: defaultVoice(), pace: voice?.pace ?? "normal", paces: PACES,
    voices: offered().map((x) => ({ name: x.id, label: x.name, style: x.style, gender: x.gender, provider: x.provider })),
  };
}
