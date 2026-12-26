// "When I clap, pause the video": something to do at a sound. The app listens for the sound (SoundEar.swift, on this Mac, nothing kept),
// only while such a wish stands, and tells the service, which does the words as if they had just been said. A wish ends when the person
// says so, with the stop button, when Jarvis quits, or at the first sound when it was for "next time". What sends, deletes or buys is
// never tied to a sound: a door that slams must not do that.
import { WEIGHTY } from "./live/weighty.js";
import { SAID_DELETE, SAID_PAY, SAID_REPLACE, SAID_SEND } from "../rules/words.js";

const ALSO = /\b(?:submit|tweet|post|publish|clear|empty|donate|throw|tell|write to|text|call|confirm|approve|accept|allow|install|shut ?down|restart|log ?out|format)\b/i;

// said -> the classes of Apple's Sound Analysis that mean it, and what it is called.
export const SOUNDS = [
  { id: "clap", name: "a clap", ids: ["clapping", "applause", "slap_smack", "gunshot_gunfire", "hammer"], said: "clap(?:s|ped|ping)?(?: (?:my|your|our|the) hands?| hands)?|(?:hear )?(?:a|the|one) clap(?:ping)?" },
  { id: "snap", name: "a finger snap", ids: ["finger_snapping"], said: "(?:snap|click)(?:s|ped|ed|ping|ing)? (?:my|your|the) fingers?|(?:hear )?(?:a|the) (?:finger )?snap|snap" },
  { id: "whistle", name: "a whistle", ids: ["whistling"], said: "whistl(?:e|es|ed|ing)|(?:hear )?(?:a|the) whistle" },
  { id: "knock", name: "a knock", ids: ["knock", "door"], said: "(?:knock|tap|bang|hit)(?:s|ed|ping|ing)?(?: (?:on|at)?(?: ?(?:the|my|a))? ?(?:table|desk|door|wall|wood))|knock(?:s|ed)?|(?:hear )?(?:a|the) knock" },
  { id: "click", name: "a click", ids: ["click"], said: "(?:make |hear )?(?:a|the) click(?:ing)?(?: (?:sound|noise))?|click (?:my|your|the) tongue" },
  { id: "cough", name: "a cough", ids: ["cough"], said: "cough(?:s|ed)?|(?:hear )?(?:a|the) cough" },
  { id: "doorbell", name: "the doorbell", ids: ["door_bell", "bell", "chime"], said: "(?:hear )?(?:the|my) (?:door ?bell)(?: rings?)?|someone rings(?: the (?:door ?)?bell)?" },
  { id: "dog", name: "a dog barking", ids: ["dog_bark", "dog"], said: "(?:hear )?(?:the|a|my) dog(?: barks?| barking)?" },
  { id: "baby", name: "a baby crying", ids: ["baby_crying"], said: "(?:hear )?(?:the|a|my) baby(?: cries| crying| starts crying)?" },
];
const ANY = SOUNDS.map((s) => s.said).join("|");
const EVERY = "(?:when(?:ever)?|every ?time|each time|any ?time|if|as soon as|the moment|once)", NEXT = "(?:the )?next time";
const WHO = "(?:(?:i|you|we|someone|somebody|there is|there's) )?(?:(?:do|make) )?";
const TIMES = "(?: (once|twice|two times|three times|again))?";
const LEAD = "(?:(?:hey|ok|okay|so|and|well|please|jarvis|can you|could you|i want you to|i'd like you to|from now on|always)[,\\s]+)*";
const FIRST = new RegExp(`^${LEAD}(?:(${EVERY})|(${NEXT})) ${WHO}(${ANY})${TIMES}(?: (?:for me|please))?(?:\\s*,\\s*(?:then |please |can you |could you |you should |i want you to )*|\\s+(?:then |please |you should |i want you to |to )*)(\\S.*)$`, "i");
const AFTER = new RegExp(`^${LEAD}(\\S.*?),? (?:(${EVERY})|(${NEXT})) ${WHO}(${ANY})${TIMES}$`, "i");
const BEGUN = new RegExp(`(?:^|\\s)(?:${EVERY}|${NEXT}) ${WHO}(?:${ANY})(?=[\\s,.!]|$)`, "i");
const OFF = new RegExp(`^${LEAD}(?:(?:stop|quit|no longer|don't|do not|turn off|cancel|forget|end|remove)(?: (?:listen(?:ing)?|react(?:ing)?|respond(?:ing)?|wait(?:ing)?|watch(?:ing)?))?(?: (?:to|for|about|with))?|you can stop (?:listening|reacting|waiting)(?: (?:to|for))?) (?:it when i |the |my |a |any |when i |to )*(clap|snap|whistl|knock|tap|click|cough|door ?bell|dog|baby|sound|noise)[a-z]*(?: (?:thing|rule|trick|sounds?|noises?|fingers?|command|control|any ?more|now))*$`, "i");
const LIST = /^(?:what|which) (?:sounds?|noises?|claps?) (?:are you|do you) (?:listen(?:ing)?|react(?:ing)?|wait(?:ing)?)(?: (?:for|to))?$/i;

const tidy = (s) => String(s ?? "").replace(/[’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?…\s]+$/, "");
const which = (words) => SOUNDS.find((s) => new RegExp(`^(?:${s.said})$`, "i").test(words.trim())) ?? null;
const often = (w) => (/twice|two/i.test(w ?? "") ? 2 : /three/i.test(w ?? "") ? 3 : 1);

/** The sentence has begun to be about a sound: nothing of it is done while it is still being said. */
const ENDING = new RegExp(`^${LEAD}(?:stop|quit|don't|do not|no longer) (?:listen|react|respond|wait|watch)(?:ing)?(?=\\s|$)`, "i"); // "… listening for the club" is still becoming "clap"
export const aboutSound = (text) => BEGUN.test(tidy(text)) || ENDING.test(tidy(text));

/** { add: { sound, words, times, once } } | { drop: id | "all" } | { list: true } | null, from the person's own words. */
export function soundWords(said) {
  const t = tidy(said);
  if (!t || t.length > 300) return null;
  if (LIST.test(t)) return { list: true };
  const off = OFF.exec(t);
  if (off) { const w = off[1].toLowerCase().replace(/ /g, ""); return { drop: SOUNDS.find((s) => s.id.startsWith(w) || w.startsWith(s.id))?.id ?? (w === "tap" ? "knock" : w === "whistl" ? "whistle" : "all") }; }
  const a = FIRST.exec(t), b = a ? null : AFTER.exec(t);
  const [once, name, times, words] = a ? [!!a[2], a[3], a[4], a[5]] : b ? [!!b[3], b[4], b[5], b[1]] : [];
  const sound = name && which(name);
  if (!sound || !words || words.length < 3) return null;
  return { add: { sound: sound.id, words: words.trim(), times: often(times), once } };
}

const PRESSING = /\b(?:click|press|tap|hit|push|select|choose|tick|check|clique|appuie)\b/i, WARM_MS = 2500;
const AGAIN_MS = 1200, TOGETHER_MS = 1600;
export class SoundRules {
  /** `run(words)` does them; `tell(rules)` lets the app know what to listen for. */
  constructor({ run, tell = () => {}, now = Date.now, can = null, warm = null }) { Object.assign(this, { run, tell, now, can, warm }); this.rules = []; this.heardAt = {}; this.last = 0; }

  list() { return this.rules.map((r) => ({ sound: r.sound, ids: SOUNDS.find((s) => s.id === r.sound).ids, words: r.said ?? r.words, times: r.times, once: r.once })); }
  /** The app hears of every change. While a rule presses something, the names on the screen are kept read (`warm`), so the press is ready. */
  changed() {
    this.tell(this.list());
    clearInterval(this.timer);
    if (!this.warm || !this.rules.some((r) => PRESSING.test(r.words))) return this.warm?.(false);
    this.warm(true);
    this.timer = setInterval(() => this.warm(true), WARM_MS);
    this.timer.unref?.();
  }

  add({ sound, words, said = null, times = 1, once = false }) {
    if (!SOUNDS.some((s) => s.id === sound)) return "error: I do not know that sound";
    if ([WEIGHTY, SAID_SEND, SAID_PAY, SAID_DELETE, SAID_REPLACE, ALSO].some((re) => re.test(words) || re.test(said ?? ""))) return `error: I do not tie that to a sound: another noise could set it off. Say it when you want it done.`;
    this.rules = [...this.rules.filter((r) => r.sound !== sound), { sound, words, ...(said && { said }), times, once }];
    this.changed();
    const name = SOUNDS.find((s) => s.id === sound).name;
    return `ok: ${once ? "The next time I hear" : "Whenever I hear"} ${times === 2 ? name.replace(/^an? /, "two ").replace(/([^s])$/, "$1s") : times === 3 ? name.replace(/^an? /, "three ").replace(/([^s])$/, "$1s") : name}: ${said ?? words}.`;
  }

  drop(which = "all") {
    const had = this.rules.length;
    this.rules = which === "all" ? [] : this.rules.filter((r) => r.sound !== which);
    if (had !== this.rules.length) this.changed();
    return had === this.rules.length ? "ok: I was not listening for that." : this.rules.length ? "ok: I no longer listen for that." : "ok: I no longer listen for sounds.";
  }

  told() { return this.rules.length ? `ok: ${this.rules.map((r) => `${SOUNDS.find((s) => s.id === r.sound).name.replace(/^\w/, (c) => c.toUpperCase())}: ${r.said ?? r.words}`).join(". ")}.` : "ok: I am not listening for any sound."; }

  /** The app heard `sound`. Returns the words that are done for it, or null. */
  heard(sound) {
    const rule = this.rules.find((r) => r.sound === sound), now = this.now();
    if (!rule || (rule.times === 1 && now - this.last < AGAIN_MS)) return null;
    const lately = [...(this.heardAt[sound] ?? []).filter((t) => now - t < TOGETHER_MS), now];
    this.heardAt = { ...this.heardAt, [sound]: lately };
    if (lately.length < rule.times) return null;
    this.heardAt = { ...this.heardAt, [sound]: [] };
    this.last = now;
    if (rule.once) { this.rules = this.rules.filter((r) => r !== rule); this.changed(); }
    this.run(rule.words);
    return rule.words;
  }
}

/** The plan for a wish about a sound, answered by Jarvis itself, or null. `can(words)`: Jarvis does them without an AI. If not, somebody looks
 * at the screen now and finds the button (sound_rule below), so that nobody has to think when the sound comes. */
export function soundPlan(said, { can = () => true } = {}) {
  const w = soundWords(said);
  if (!w || (w.add && !can(w.add.words))) return null;
  return { rounds: [[{ name: "sound_rule", args: w }]], check: (t) => { const r = String(t.at(-1) ?? ""); return { ok: /^ok: /.test(r), text: r.replace(/^(?:ok|error): /, "") }; } };
}

export const SOUND_HELP = "What Jarvis does at a sound (a clap, a finger snap, a whistle, a knock …). Nobody thinks when the sound comes, so prepare it now: look at the screen, find the button or key, and give words as ONE plain command Jarvis does alone: press <the button's exact name>, press the <key> key, open <app or site>, play, pause, scroll down, next tab, volume up. Do not carry it out now.";
export const SOUND_PROPERTIES = {
  sound: { type: "string", enum: SOUNDS.map((s) => s.id) }, words: { type: "string", description: "The plain command, for example: press Next video" }, said: { type: "string", description: "What the person calls it, in a few words" },
  times: { type: "number", description: "2 for two claps in a row" }, once: { type: "boolean", description: "Only the next time" }, drop: { type: "string", description: "A sound to stop listening for, or all" } };
export const wantsSound = (messages) => messages.some((m) => m.role === "user" && aboutSound(typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")));

export async function runSoundRule(args = {}, { rt, rules = rt?.sounds } = {}) {
  if (!rules) return { text: "error: sounds need the Jarvis app" };
  if (args.sound && args.words) {
    if (rules.can && !rules.can(args.words)) return { text: `error: Jarvis cannot do “${args.words}” alone. Give one plain command, such as: press <exact name of a button on the screen>, press the space key, open Notes, pause, next tab` };
    return { text: rules.add({ sound: args.sound, words: args.words, said: args.said, times: args.times, once: args.once }) };
  }
  return { text: args.add ? rules.add(args.add) : args.drop ? rules.drop(args.drop) : rules.told() };
}
