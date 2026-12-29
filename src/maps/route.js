// A route in Maps as one step: the address opens it, an hour of leaving or arriving is set in "Time and Options", and what Maps says about each way there
// is given back. Before, the window was read twice and the hour took 5 to 12 single clicks, each with a wait for Claude: 15 to 48 s (c6 to c11, 28 Dec 2026).
// The parts of the window are found by their ids and their order, never by their words, so that it works in every language.
// Off: agent.mapsRoute: false or OPENSKYDIVE_MAPS_ROUTE=0; then the address is only opened.
import { isOff } from "../agent/switches.js";

const APP = "Maps", READ_MS = 250, ROUTES_MS = 7000, LOADING_MS = 5500, PANEL_MS = 2500, TRY_MS = 1000, SAME = 8, SETTLE_MS = 600, KEY_MS = 90, TRIES = 3, MONTHS = 3;
const pauseFor = (ms) => new Promise((r) => setTimeout(r, ms)), two = (n) => String(n).padStart(2, "0");
const LINE = /^\s*(\d+) ([a-z ]+?)(?: \((disabled|selected)\))?(?: Description: (.*?))?(?:, Help: .*?)?(?:,? ?ID: ([\w.-]+))?(?:, Value: (.*?))?(?:,? ?Secondary Actions: .*)?$/i;
/** The lines of the window: { n, role, state, says, id, value }. */
const parts = (ax) => String(ax).split("\n").map((l) => LINE.exec(l.replace(/[\u00a0\u202f]/g, " "))).filter(Boolean).map((m) => ({ n: Number(m[1]), role: m[2].trim(), state: m[3], says: m[4]?.trim() ?? "", id: m[5] ?? "", value: m[6] ?? "" }));

/** What Maps says when it finds no way, in English, French and Spanish; its error screen has an id of its own in every language. For a name it does not
 *  know it says "a problem connecting to the server" and keeps the words as they were given (Riga, 29 Dec 2026). */
const NO_WAY = /directions (?:are )?not available|itin[ée]raires? (?:non|in)disponibles?|indicaciones no disponibles|\bID: ErrorScreenView\b/i;
const LOADS = /\bID: LoadingScreenView\b/;
/** An address for a route, without the words of our own in it: { url, leave, arrive }, or null when it is no route. */
export function routeOf(address) {
  let u; try { u = new URL(String(address).replace(/^maps:\/\/\/?(?=\?)/i, "https://maps.apple.com/")); } catch { return null; }
  if (u.hostname !== "maps.apple.com" || !u.searchParams.get("daddr")) return null;
  const [leave, arrive] = ["leave", "arrive"].map((k) => { const v = u.searchParams.get(k); u.searchParams.delete(k); return v; });
  return { url: u.href, leave, arrive };
}
/** "10:00", "2026-12-29T10:00" → { day: Date at midnight, h, m }; an hour alone is the next time the clock shows it. */
export function whenOf(value, now = new Date()) {
  const m = /^(?:(\d{4})-(\d\d)-(\d\d)[T ])?(\d{1,2}):(\d\d)/.exec(String(value ?? "").trim());
  if (!m || +m[4] > 23 || +m[5] > 59) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), h = +m[4], min = +m[5];
  const day = m[1] ? new Date(+m[1], +m[2] - 1, +m[3]) : h * 60 + min > now.getHours() * 60 + now.getMinutes() ? today : new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  return { day, h, m: min };
}

const isWay = (p) => p.id.startsWith("TitleLabel-SubtitleLabel"); // on foot it goes on with -ElevationChart…
/** What Maps says about each way: "37 min, Scheduled every 10 min · 10:38 ETA; walking 12 min". */
export function waysIn(ax) {
  const all = parts(ax), from = all.findIndex((p) => p.id === "TransportTypePicker"), out = [];
  if (from < 0) return [];
  for (const p of all.slice(from)) {
    if (isWay(p) && !/\d/.test(p.says)) continue; // "Create a Custom Route"
    if (isWay(p)) out.push({ says: p.says, walks: [] });
    else if (out.length && p.role === "text" && /^\d{1,3}$/.test(p.says)) out.at(-1).walks.push(p.says);
  }
  return out.map((w) => `${w.says}${w.walks.length ? `; on foot ${w.walks.join(" + ")} min` : ""}`);
}
const MODES = { r: ["TransitButton", "public transport"], w: ["WalkButton", "a way on foot"], d: ["DriveButton", "a way by car"], c: ["CyclingButton", "a way by bicycle"] };
/** What Maps took the two places for, and whether it shows another kind of way than was asked for. "Central" once became a place in America, a castle the
 *  "Argyle Battery", and a way on foot stood there for public transport; nobody was told (28 Dec 2026). */
const plain = (t) => String(t).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** The town alone for a place in it: "Ljubljana" for "Ljubljana railway station, Ljubljana, Slovenia" began the way 1 km off, unsaid (29 Dec 2026). Some
 *  stations are called like their town, so it is asked for once more and not refused. */
const onlyTown = (asked, took) => { const [place, ...towns] = String(asked ?? "").split(",").map(plain); return !!took && plain(took) !== place && (towns.includes(plain(took)) || place.startsWith(`${plain(took)} `)); };
export function takenAs(ax, url) {
  const all = parts(ax), names = all.filter((p) => /WaypointNameText$/.test(p.id)).map((p) => p.says), want = MODES[/[?&]dirflg=(\w)/.exec(String(url ?? ""))?.[1]];
  const tabs = all.filter((p) => p.role === "tab" && /^(?:Drive|Walk|Transit|Cycling)Button$/.test(p.id)), on = tabs.find((p) => p.state === "selected"), ways = all.filter((p) => isWay(p) && /\d/.test(p.says));
  const foot = want === MODES.r && ways.length > 0 && ways.every((p) => /ElevationChart/.test(p.id)), other = want && on && on.id !== want[0] ? Object.values(MODES).find((m) => m[0] === on.id)?.[1] : foot ? MODES.w[1] : null;
  let q; try { q = new URL(String(url)).searchParams; } catch { q = new URLSearchParams(); }
  const towns = names.length > 1 ? [[q.get("saddr"), names[0]], [q.get("daddr"), names.at(-1)]].filter(([a, t]) => onlyTown(a, t)).map(([a, t]) => ` “${t}” is probably the town itself and not “${a.split(",")[0]}”: open the way once more with its local name or its street; comes the same again, say it plainly.`).join("") : "";
  return `${towns}${names.length > 1 && !towns ? ` Maps took the places for “${names[0]}” and “${names.at(-1)}”: its street or its name in the country's language is the same place and good. Only when one is plainly another place, say so in your answer.` : ""}${other ? ` ${want[1][0].toUpperCase()}${want[1].slice(1)} was asked for, but Maps shows ${other}: say that plainly.` : ""}`;
}
/** Can these ways belong to the hour that was set? For some seconds Maps still shows those of now: "Tram scheduled at 01:21" after ten o'clock was set. */
export function fits(way, { h, m }, arrive) {
  const c = [...way.split("; on foot")[0].matchAll(/\b(\d{1,2})[:.](\d\d)(?:\s?([ap])\.?m)?/gi)].at(-1);
  if (!c) return true;
  const at = ((+c[1] % (c[3] ? 12 : 24)) + (/p/i.test(c[3] ?? "") ? 12 : 0)) * 60 + +c[2], gap = arrive ? h * 60 + m - at : at - h * 60 - m;
  return (gap + 1440) % 1440 < 720 || Math.abs(gap) <= 10;
}
const chosen = (all) => all.find((p) => p.id === "SubtitleLabel" && p.role === "button");

/** Sets the hour in "Time and Options". Gives back { day } as it was set, or throws. */
async function setTime({ day, h, m }, arrive, { look, click, key, scroll, pause }) {
  const until = async (test, ms = PANEL_MS) => { for (let t = 0; ; t += READ_MS) { const all = parts(await look()), hit = test(all); if (hit) return { all, hit }; if (t >= ms) throw new Error("Maps did not show its time options"); await pause(READ_MS); } };
  const tabs = (all) => { const own = all.filter((p) => p.role === "tab" && p.id === "OptionLabel"); return own.length >= 3 && own; };
  /** Presses what `find` finds until `test` is so: the first press after Maps has opened, or out of a field that is being typed in, is sometimes lost. */
  const press = async (find, test, ms = PANEL_MS) => { let hit = (await until(find, ms)).hit; for (let i = 0; ; i++) { await click(hit.n); try { return await until(test, TRY_MS); } catch (e) { if (i > 1) throw e; hit = find(parts(await look())); if (!hit) return until(test); } } };
  const panel = await press(chosen, tabs, ROUTES_MS), tab = panel.hit[arrive ? 2 : 1];
  if (tab.state !== "selected") await click(tab.n);
  const isNext = (p) => p.id === "DatePicker.NextMonth", shown = (all) => { const i = all.findIndex(isNext); return i >= 0 && { next: all[i], back: all.find((p) => p.id === "DatePicker.PreviousMonth"), days: all.slice(i + 1).filter((p) => p.role === "button" && !/^\d{1,2}[:.]\d\d/.test(p.says) && /\d/.test(p.says)), clock: all.slice(i + 1).find((p) => p.role === "button" && /^\d{1,2}[:.]\d\d/.test(p.says)) }; };
  const now = new Date(), months = (day.getFullYear() - now.getFullYear()) * 12 + day.getMonth() - now.getMonth();
  let { hit } = await until((all) => { const s = shown(all); return s && s.clock && s; }), set = day;
  const fresh = async () => { ({ hit } = await until((all) => { const s = shown(all); return s && s.clock && s; })); };
  const turn = async (n) => { for (let i = 0; i < Math.abs(n); i++) { const b = n > 0 ? hit.next : hit.back; if (!b || b.state === "disabled") return; await click(b.n); await pause(READ_MS); await fresh(); } };
  if (months > 0 && months <= MONTHS) await turn(months);
  let target = months <= MONTHS ? hit.days[day.getDate() - 1] : null;
  if (!target || target.state === "disabled") { // too far ahead for Maps: the same day of the week, as soon as it can be
    const near = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (((day.getDay() - now.getDay() + 7) % 7) || 7)), there = near.getMonth() === now.getMonth() ? 0 : 1;
    await turn(there - (months > 0 && months <= MONTHS ? months : 0));
    target = hit.days[near.getDate() - 1]; set = near;
    if (!target || target.state === "disabled") throw new Error("Maps does not offer that day");
  }
  if (target.state !== "selected") { await click(target.n); await pause(READ_MS); ({ hit } = await until((all) => { const s = shown(all); return s && s.clock && s; })); }
  const half = /[ap]\.?m/i.test(hit.clock.says), want = half ? `${h % 12 || 12}:${two(m)}` : `${two(h)}:${two(m)}`, is = (s) => s.replace(".", ":").replace(/^0(?=\d:)/, "").startsWith(want.replace(/^0(?=\d:)/, "")) && (!half || (h < 12 ? /a\.?m/i : /p\.?m/i).test(s));
  for (let i = 0; i < TRIES && !is(hit.clock.says); i++) {
    await scroll(hit.clock.n); await pause(READ_MS); // the field lies under a button when the window is low, and a click there does nothing
    ({ hit } = await until((all) => { const s = shown(all); return s && s.clock && s; }));
    await click(hit.clock.n, true); await pause(2 * KEY_MS);
    // One by one: as a row 2 ms apart, Maps lost one of the three noughts of 10:00 in every second try and set 01:00 (c18 and c20, 28 Dec 2026).
    for (const k of [...`${two(half ? h % 12 || 12 : h)}${two(m)}`, ...(half ? [h < 12 ? "a" : "p"] : []), "Return"]) { await key(k, i > 0); await pause(KEY_MS); } // a second try is typed slowly
    for (let k = 0; k < 5; k++) { await pause(READ_MS); await fresh(); if (is(hit.clock.says)) break; } // the field tells the new hour a moment later
  }
  if (!is(hit.clock.says)) throw new Error(`the time stayed at ${hit.clock.says}`);
  await press((all) => all.find((p) => p.id === "SaveButtonButton" && p.state !== "disabled"), chosen);
  return { day: set };
}

/** Out of the box again without an hour: "Leave Now" and Done, because closing it asks first whether to discard the changes. */
async function leaveBox({ look, click, pause }) {
  const find = async (test) => parts(await look()).find(test), done = (p) => p.id === "SaveButtonButton";
  if (!(await find(done))) return;
  const now = await find((p) => p.role === "tab" && p.id === "OptionLabel");
  if (now && now.state !== "selected") { await click(now.n); await pause(READ_MS); }
  const out = (await find((p) => done(p) && p.state !== "disabled")) ?? await find((p) => p.id === "CloseButton");
  if (out) { await click(out.n); await pause(SETTLE_MS); }
}

/** After the address was given to Maps: the hour, if one was asked for, and the ways it shows. A sentence for Claude, or null when nothing could be read. */
export async function readRoute(route, { engine, signal, onStep, cfg, log, pause = pauseFor, now = Date.now } = {}) {
  const begun = now(), told = (s) => { log?.(`maps route ${((now() - begun) / 1000).toFixed(1)} s: ${s.replace(/\n/g, " / ").slice(0, 400)}`); return s; };
  const x = engine?.x;
  if (cfg?.agent?.mapsRoute === false || isOff("OPENSKYDIVE_MAPS_ROUTE") || typeof x?.ax !== "function") return null;
  let none = 0, seen = "", names0 = "", loads = false, setting = false; // how often in a row Maps has said that there is no way, and between which places
  const look = async () => { signal?.throwIfAborted?.(); const ax = seen = await x.ax(APP).catch(() => ""); none = NO_WAY.test(ax) ? none + 1 : 0; loads = LOADS.test(ax);
    if (none || loads) names0 = parts(ax).filter((p) => /WaypointNameText$/.test(p.id)).map((p) => p.says).join("” to “");
    if (setting && none >= 3) throw new Error("there is no way to set it for"); // the hour took 9 s more before it was said (28 Dec 2026)
    return ax;
  };
  // After every single click and key the whole window was read once more, and nobody used it: 11 times for one hour, 0.3 s each (28 Dec 2026). `read` where it has
  // to come to rest first.
  const steps = async (list, read = false) => { const r = await engine.plan({ app: APP, steps: list }, { signal, onStep, skipState: () => !read }); if (r?.ok === false) throw new Error(r.failed?.error ?? "a step in Maps did not go through"); };
  /** The ways as soon as they are at rest; after the hour was set not the old ones, unless they stay (by car they may be the same). */
  const ways = async (before = null, fit = () => true) => { const from = now(), end = from + ROUTES_MS; let last = ""; for (let n = 0; now() < end && n < ROUTES_MS / READ_MS && none < 3 && !(loads && !last && now() - from > LOADING_MS); n++) { const s = waysIn(await look()).join("\n"); if (s && s === last && s.split("\n").every(fit) && (s !== before || n > SAME)) break; last = s; await pause(READ_MS); } return last ? last.split("\n") : []; };
  const asked = route.arrive ?? route.leave, at = asked ? whenOf(asked) : null;
  let list = at ? [] : await ways(), note = "", before = null;
  if (asked && !at) note = " The time was not understood: give leave or arrive as 2026-12-29T10:00.";
  else if (at) {
    try {
      const hands = { look, pause, click: (n, rest) => steps([{ click: n }], rest), key: (k, rest) => steps([{ key: k }], rest), scroll: (n) => steps([{ scroll: { target: n, direction: "down", pages: 1 } }], true) };
      const names = async () => parts(await look()).filter((p) => /WaypointNameText$/.test(p.id)).map((p) => p.says).join("|");
      // With a way on the screen already, the new one comes a moment later and shuts the box that was just opened: once more then (Cologne, c26, 28 Dec 2026).
      setting = true;
      let day; const was = await names();
      try { before = waysIn(await look()).join("\n"); ({ day } = await setTime(at, !!route.arrive, hands)); } catch (e) {
        if (signal?.aborted || (await leaveBox(hands).catch(() => {}), await names()) === was) throw e;
        before = waysIn(await look()).join("\n"); ({ day } = await setTime(at, !!route.arrive, hands));
      }
      const fit = (w) => fits(w, at, !!route.arrive);
      setting = false; await pause(SETTLE_MS); list = await ways(before, fit);
      const said = `${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} at ${two(at.h)}:${two(at.m)}`;
      note = ` Set to ${route.arrive ? "arrive by" : "leave at"} ${said}${day - at.day ? ", because Maps does not plan as far ahead as the day asked for: tell the user" : ""}.${list.every(fit) ? "" : " But the ways below may still be those of now: look at Maps once more."}`;
    } catch (e) { setting = false; if (signal?.aborted) throw e; note = ` The time could not be set (${e.message}); these are the ways as of now.`;
      // The open box hides the ways: "no way there yet" was said twice, after 7 s of looking behind it (c20, 28 Dec 2026).
      await leaveBox({ look, pause, click: (n) => steps([{ click: n }]) }).catch(() => {});
      list = await ways();
    }
  }
  // A palace in Vilnius became one in Luxembourg, and Maps went on "loading": five more steps by hand, 30 s (29 Dec 2026).
  if (!list.length && (none >= 3 || (loads && names0))) return told(`Maps found no way${names0 ? ` from “${names0}”` : ""}. It may not know a name, or have taken another place of that name: give both once more, exactly, the place by its full official or local name or its street, with the city and the country, a station by its local name (Wien Hauptbahnhof, not Vienna Central Station).${note}`);
  if (!list.length) return note ? told(`Maps shows no way there yet: look at it.${note}`) : null;
  return told(`Maps shows the way, and it stays open.${note} The ways it offers (its own words; the first one is chosen):\n${list.map((w, i) => `${i + 1}. ${w}`).join("\n")}\n${takenAs(seen, route.url).trim()}${seen && takenAs(seen, route.url) ? " " : ""}${/probably the town itself/.test(takenAs(seen, route.url)) ? "" : "No further look at Maps is needed for the time it takes; "} the numbers of the lines stand only in its picture.`);
}
