// press_named: "click Save in Pages", "turn on Play sound on startup in sound settings". The words name the control, so
// the accessibility text finds it exactly and no model looks for it. Instant requests use it (instant.js); models are not
// offered it, they have click. The press is a plan step like any other: the guard judges it (src/rules/) and the pointer goes there.
// It acts on one clear match only; none or several is an error, and the request goes to the brain.
import { runMacSettings } from "./macsettings.js";

const SETTINGS = "com.apple.systempreferences";
const ROLES = "button|link|tab|check ?box|radio button|menu button|pop up button|switch|toggle button|menu item";
const LINE = new RegExp(`^\\s*(\\d+) (${ROLES})(?: \\((disabled|selected)[^)]*\\))?(?: (.*))?$`, "i");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (s) => String(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[“”"…]|\.{3}$/g, "").replace(/\s+/g, " ").trim();

/** The controls in an accessibility text: {index, role, disabled, names, value}. */
export function controls(ax) {
  return ax.split("\n").map((l) => LINE.exec(l)).filter(Boolean).map((m) => {
    const rest = (m[4] ?? "").replace(/,? ?Secondary Actions:.*$/, ""), of = (k) => new RegExp(`(?:^|, )${k}: (.*?)(?=, (?:Description|Value|ID|Help): |$)`).exec(rest)?.[1];
    const bare = /^(?:Description|Value|ID|Help): /.test(rest) ? "" : rest.replace(/, (?:Description|Value|ID|Help): .*$/, "");
    return { index: Number(m[1]), role: m[2].toLowerCase(), disabled: m[3] === "disabled", names: [bare, of("Description")].filter(Boolean).map(plain), value: of("Value") };
  });
}

/** The one control called `name`, or an error text. */
export function pickNamed(ax, name) {
  const want = plain(name), all = controls(ax), hits = all.filter((c) => c.names.includes(want));
  if (hits.length > 1) return { error: `${hits.length} controls are called “${name}”` };
  if (!hits.length) return { error: `nothing here is called “${name}”` };
  return hits[0].disabled ? { error: `“${name}” is there but cannot be pressed now` } : { hit: hits[0] };
}

/** The switch that belongs to the words `name`: named itself, or the first one right after that text. */
export function pickSwitch(ax, name) {
  const want = plain(name), isSwitch = (c) => /switch|check ?box|toggle/.test(c.role), all = controls(ax).filter(isSwitch);
  const own = all.filter((c) => c.names.includes(want));
  if (own.length === 1) return own[0];
  const lines = ax.split("\n"), texts = lines.map((l, i) => ({ i, t: /^\s*\d+ text (?:Value: )?(.*?)(?:, (?:ID|Secondary Actions): .*)?$/.exec(l)?.[1] })).filter((x) => x.t && plain(x.t) === want);
  if (texts.length !== 1) return null;
  for (const l of lines.slice(texts[0].i + 1, texts[0].i + 5)) {
    if (/^\s*\d+ text /.test(l)) return null; // the next setting's own words
    const c = controls(l)[0];
    if (c && isSwitch(c)) return c;
  }
  return null;
}

export async function runPressNamed(args = {}, { rt, agent, run, signal } = {}) {
  const engine = rt?.engine, x = engine?.x, name = String(args.name ?? "").trim();
  if (!name || typeof x?.ax !== "function") return { text: "error: name is required" };
  const press = async (app, index) => {
    const r = await engine.plan({ app, steps: [{ click: index }] }, { signal, onStep: (s) => agent?.onStep?.(s) });
    if (r?.ok === false) throw new Error(r.failed?.error ?? "the press did not go through");
  };
  try {
    if (args.on === undefined) {
      const app = String(args.app ?? ""), { hit, error } = pickNamed(await x.ax(app), name);
      if (!hit) return { text: `error: ${error} in ${app}` };
      await press(app, hit.index);
      return { app, text: `ok: pressed “${name}” in ${app}` };
    }
    const opened = await runMacSettings({ page: args.page }, { ...(run && { run }), behind: true });
    if (!/^ok/.test(opened.text)) return opened;
    let sw = null;
    for (let i = 0; i < 20 && !sw; i++) { sw = pickSwitch(await x.ax(SETTINGS).catch(() => ""), name); if (!sw) await wait(150); }
    if (!sw) return { text: `error: no switch called “${name}” on that Settings page` };
    const is = (c) => /^(?:1|on|true)$/i.test(c?.value ?? ""), state = args.on ? "on" : "off";
    if (is(sw) === args.on) return { app: SETTINGS, text: `ok: “${name}” is already ${state}` };
    await press(SETTINGS, sw.index);
    for (let i = 0; i < 12; i++) { await wait(120); if (is(pickSwitch(await x.ax(SETTINGS), name)) === args.on) return { app: SETTINGS, text: `ok: “${name}” is now ${state}` }; }
    return { text: `error: “${name}” did not turn ${state}; macOS may want the Mac's password for it` };
  } catch (e) { return { text: `error: ${e.message}` }; }
}
