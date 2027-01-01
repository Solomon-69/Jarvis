// Whose voice is it (src/voice/whose.js)? Voices here are made-up prints; real ones are measured in Notes/Voiceprint.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Known, Whose, PIECE } from "../src/voice/whose.js";
import { Spoken } from "../src/voice/spoken.js";
import { AVERAGE } from "../src/voice/average-voice.js";

const RATE = 16000, WINDOW = 512;
// A sample's value says who speaks: 1 = Ann, 2 = Bob, 0 = nobody. The print of a piece mixes them by their share.
const face = (k) => AVERAGE.map((_, i) => (i % 3 === k ? (i % 2 ? 0.1 : -0.1) : 0));
const FACES = [null, face(1), face(2)];
const print = async (x) => { const n = [0, 0, 0]; for (const v of x) n[v] += 1; const all = n[1] + n[2] || 1; return AVERAGE.map((a, i) => a + (n[1] * FACES[1][i] + n[2] * FACES[2][i]) / all); };
const say = (who, s) => new Float32Array(Math.round((s * RATE) / WINDOW) * WINDOW).fill(who);

/** Listens to `parts` ([who, seconds]) as the worker does; answers what was read: "ann" and "bob" where that voice was in the sound given to the reader. */
async function listen(parts, { whose = new Whose({ print }), named = () => false } = {}) {
  const out = [];
  const reader = async (samples, { settled, from }) => {
    const own = await whose.only(samples, from), alone = own.theirs > 0.95;
    if (alone && !named()) return "";
    const has = (k) => (alone ? samples : own.samples).filter((v) => v === k).length / RATE;
    const text = [has(1) > 0.3 ? `ann ${has(1).toFixed(1)}` : "", has(2) > 0.3 ? `bob ${has(2).toFixed(1)}` : "", named() ? "jarvis" : ""].filter(Boolean).join(" ");
    if (settled) whose.read(text, from, from + samples.length);
    return text;
  };
  let t = 0;
  const spoken = new Spoken({ decode: reader, clock: () => t * 1000, runUp: () => (whose.other ? 2.2 : 0.9), result: (text, how) => { if (how.final) out.push({ text, at: +t.toFixed(1) }); } });
  spoken.at = whose.at; // one take that goes on
  for (const [who, s] of parts) {
    const sound = say(who, s);
    for (let i = 0; i < sound.length; i += WINDOW) { const w = sound.subarray(i, i + WINDOW); t += WINDOW / RATE; spoken.feed(w, whose.feed(w, who !== 0)); await null; await null; if (i % (WINDOW * 8) === 0) await new Promise((r) => setImmediate(r)); }
  }
  await spoken.close();
  return { out, whose };
}

test("somebody else who talks on does not keep the user's sentence open, and their words are not read", async () => {
  const { out, whose } = await listen([[1, 5], [0, 1.2]]);
  assert.match(out[0].text, /^ann 5/);
  await whose.meant(out[0].text);
  assert.ok(whose.user);
  const again = await listen([[2, 4], [1, 6], [2, 12], [0, 1.5]], { whose });
  const own = again.out.find((o) => /ann/.test(o.text));
  assert.ok(own.at < 13.5, `the sentence ended at 10 s and was over at ${own.at} s`);
  assert.ok(+/ann ([\d.]+)/.exec(own.text)[1] > 5.4, own.text); // nothing of the user's own is lost
  assert.ok(+(/bob ([\d.]+)/.exec(own.text)?.[1] ?? 0) <= 1.8, own.text); // a moment at the seam may stay
  assert.ok(!again.out.some((o) => /^bob/.test(o.text)), JSON.stringify(again.out));
});

test("without a known voice, and for words too short to tell, nothing changes", async () => {
  const { out } = await listen([[2, 5], [0, 1.2], [1, 3], [0, 1.2]]);
  assert.deepEqual(out.map((o) => o.text.slice(0, 3)), ["bob", "ann"]);
  const { whose } = await listen([[1, 5], [0, 1.2]]).then(async (r) => { await r.whose.meant(r.out[0].text); return r; });
  const short = await listen([[2, 5], [0, 1], [1, 0.6], [0, 1.2]], { whose });
  assert.match(short.out.at(-1).text, /^ann 0\.6/); // "stop", straight after somebody else's words
});

test("a second person comes in by the name, and a voice from before is known again", async () => {
  const known = new Known(), first = new Whose({ print, known });
  const a = await listen([[1, 5], [0, 1.2]], { whose: first });
  await first.meant(a.out[0].text);
  const b = await listen([[2, 5], [0, 1.2]], { whose: first, named: () => true });
  assert.match(b.out.at(-1).text, /bob.*jarvis/);
  await first.meant(b.out.at(-1).text);
  const c = await listen([[2, 4], [0, 1.2]], { whose: first });
  assert.match(c.out.at(-1).text, /^bob/);
  assert.equal(known.people.length, 2);
  const next = new Whose({ print, known });
  await listen([[1, 3]], { whose: next });
  assert.ok(next.user, "known again from the first two seconds");
  assert.equal(PIECE, 2 * RATE);
});

test("two pieces that are plainly somebody else, or three that hardly are the user, and one that is ends it", () => {
  const w = new Whose({ print });
  w.user = { limit: 0.3, own: [], pieces: [] }; w.sure = true;
  const after = (...likes) => { w.low = 0; for (const l of likes) w.low = w.count(l); return w.other; };
  assert.deepEqual([after(0.1), after(0.1, 0.2), after(0.35, 0.36), after(0.35, 0.36, 0.34), after(0.1, 0.5, 0.1), after(0.39, 0.39, 0.39)], [false, true, false, true, false, false]);
});

test("a short question of the user in the middle of somebody else's talk is read, and only that", async () => {
  const { out, whose } = await listen([[1, 5], [0, 1.2]]);
  await whose.meant(out[0].text);
  const again = await listen([[2, 6], [1, 1.5], [2, 8], [0, 1.5]], { whose });
  const own = again.out.find((o) => /ann/.test(o.text));
  assert.ok(+/ann ([\d.]+)/.exec(own.text)[1] >= 1.2, JSON.stringify(again.out));
  assert.ok(+(/bob ([\d.]+)/.exec(own.text)?.[1] ?? 0) < 2.6, own.text);
});

test("a new voice that is a little like the last conversation's is not taken for it, and nothing of it is cut out", async () => {
  // Cat is as like Ann as two voices through one loudspeaker are (0.55).
  const cat = AVERAGE.map((_, i) => 0.55 * FACES[1][i] + 0.84 * FACES[2][i]), mixed = async (x) => { const n = x.filter((v) => v === 1).length / x.length; return AVERAGE.map((a, i) => a + n * FACES[1][i] + (1 - n) * cat[i]); };
  const known = new Known(), a = await listen([[1, 5], [0, 1.2]], { whose: new Whose({ print: mixed, known }) });
  await a.whose.meant(a.out[0].text);
  const next = new Whose({ print: mixed, known }), b = await listen([[2, 9], [0, 1.2]], { whose: next });
  assert.ok(+/bob ([\d.]+)/.exec(b.out[0].text)[1] > 8.8, JSON.stringify(b.out));
  assert.equal(next.user, null);
});

test("somebody who calls while another person's conversation is still open is heard from the first word to the last", async () => {
  const whose = new Whose({ print });
  await listen([[1, 4], [0, 1.5]], { whose });
  await whose.meant("ann 4.0");
  // Bob: "Hey Jarvis, please make five slides ...". The name is read after about a second.
  const parts = say(2, 7); let silenced = 0;
  for (let i = 0; i < parts.length; i += WINDOW) { if (i === RATE - (RATE % WINDOW)) whose.calledBy(); if (!whose.feed(parts.subarray(i, i + WINDOW), true)) silenced += 1; await new Promise((r) => setImmediate(r)); }
  assert.equal(silenced, 0);
  assert.equal((await whose.only(parts, whose.at - parts.length)).theirs, 0);
});

test("without a call the same voice is somebody else's, and the user's own call changes nothing", async () => {
  const whose = new Whose({ print });
  await listen([[1, 4], [0, 1.5]], { whose });
  await whose.meant("ann 4.0");
  const own = say(1, 5); for (let i = 0; i < own.length; i += WINDOW) { if (i === RATE - (RATE % WINDOW)) whose.calledBy(); whose.feed(own.subarray(i, i + WINDOW), true); await new Promise((r) => setImmediate(r)); }
  assert.ok(whose.user && whose.sure);
  let silenced = 0; const other = say(2, 5); for (let i = 0; i < other.length; i += WINDOW) { if (!whose.feed(other.subarray(i, i + WINDOW), true)) silenced += 1; await new Promise((r) => setImmediate(r)); }
  assert.ok(silenced > 20);
});

test("a short question of somebody else right after their call is kept, and a late one without a call is not", async () => {
  const feed = async (whose, sound) => { for (let i = 0; i < sound.length; i += WINDOW) { const w = sound.subarray(i, i + WINDOW); whose.feed(w, w[0] !== 0); await new Promise((r) => setImmediate(r)); } return whose.at - sound.length; };
  const begin = async () => { const whose = new Whose({ print }); await listen([[1, 4], [0, 1.5]], { whose }); await whose.meant("ann 4.0"); return whose; };
  const whose = await begin(); await feed(whose, say(2, 0.8)); whose.calledBy(); await feed(whose, say(0, 0.5));
  const asked = say(2, 2.1), from = await feed(whose, asked);
  if (whose.user) { assert.ok((await whose.only(asked, from)).theirs > 0.95); assert.ok(whose.answersCall(from)); }
  assert.equal((await whose.only(asked, from)).theirs, 0); assert.equal(whose.user, null);
  const other = await begin(), late = await feed(other, say(2, 2.1)); assert.ok(!other.answersCall(late)); assert.ok(other.user);
  await feed(other, say(0, 1)); other.calledBy(); await feed(other, say(0, 4)); assert.ok(!other.answersCall(await feed(other, say(2, 2.1))), "four seconds later it is no answer to the call"); 
});

test("two people who call within ten seconds of each other are both heard", async () => {
  const feed = async (whose, sound) => { for (let i = 0; i < sound.length; i += WINDOW) { const w = sound.subarray(i, i + WINDOW); whose.feed(w, w[0] !== 0); await new Promise((r) => setImmediate(r)); } return whose.at - sound.length; };
  const whose = new Whose({ print }); await listen([[1, 4], [0, 1.5]], { whose }); await whose.meant("ann 4.0");
  const hers = await feed(whose, say(1, 0.8)); whose.calledBy(hers); await feed(whose, say(1, 2)); await feed(whose, say(0, 4)); // Ann calls once more, for a short thing
  const at = whose.called; whose.calledBy(hers + RATE); assert.equal(whose.called, at, "the same call read again is no new one");
  const his = await feed(whose, say(2, 0.8)); whose.calledBy(his);
  const asked = say(2, 3), from = await feed(whose, asked), lost = (await whose.only(asked, from)).theirs;
  assert.ok(lost === 0 || whose.answersCall(from), `${lost} of Bob's words were left out`);
  assert.equal(whose.user, null);
});

test("somebody who calls and is hardly told from the last user is heard to the end, also after a pause; the user's own call still keeps strangers out", async () => {
  const feed = async (whose, sound) => { let silenced = 0; for (let i = 0; i < sound.length; i += WINDOW) { const w = sound.subarray(i, i + WINDOW); if (!whose.feed(w, w[0] !== 0) && w[0]) silenced += 1; await new Promise((r) => setImmediate(r)); } return silenced; };
  // Dan is as like Ann as two of the test voices are: just above the limit, 0.35 to 0.43 (31 Dec 2026).
  for (const like of [0.3, 0.36, 0.4]) for (const pause of [0.4, 3]) {
    const dan = AVERAGE.map((_, i) => like * FACES[1][i] + Math.sqrt(1 - like * like) * FACES[2][i]);
    const mixed = async (x) => { const said = x.filter((v) => v).length || 1, n = x.filter((v) => v === 1).length / said; return AVERAGE.map((a, i) => a + n * FACES[1][i] + (1 - n) * dan[i]); };
    const begin = async () => { const whose = new Whose({ print: mixed }); await listen([[1, 4], [0, 1.5]], { whose }); await whose.meant("ann 4.0"); return whose; };
    const whose = await begin(); await feed(whose, say(2, 0.8)); whose.calledBy(whose.at - 0.8 * RATE); await feed(whose, say(0, pause));
    const asked = say(2, 5); assert.equal(await feed(whose, asked), 0, `alike ${like}, pause ${pause} s`);
    assert.equal((await whose.only(asked, whose.at - asked.length)).theirs, 0);
    const own = await begin(); await feed(own, say(1, 0.8)); own.calledBy(own.at - 0.8 * RATE); await feed(own, say(1, 4));
    assert.ok(await feed(own, say(2, 5)) > 20 && own.user, `alike ${like}: a stranger who talks on after the user's request stays out`);
  }
});

// "Ask whether they are open on Sunday" was heard and thrown away: the caller's first words were a little like the last user's, the later ones not (1 Jan 2027).
test("a caller whose first words are a little like the last user's keeps all the later ones", async () => {
  const face = (like) => AVERAGE.map((_, i) => like * FACES[1][i] + Math.sqrt(1 - like * like) * FACES[2][i]), early = face(0.44), late = face(0.1);
  const printed = async (x) => { const said = x.filter((v) => v).length || 1, of = (k) => x.filter((v) => v === k).length / said, [a1, a2, a3] = [of(1), of(2), of(3)]; return AVERAGE.map((a, i) => a + a1 * FACES[1][i] + a2 * early[i] + a3 * late[i]); };
  const feed = async (whose, sound) => { let silenced = 0; for (let i = 0; i < sound.length; i += WINDOW) { const w = sound.subarray(i, i + WINDOW); if (!whose.feed(w, w[0] !== 0) && w[0]) silenced += 1; await new Promise((r) => setImmediate(r)); } return silenced; };
  const whose = new Whose({ print: printed }); await listen([[1, 4], [0, 1.5]], { whose }); await whose.meant("ann 4.0");
  await feed(whose, say(2, 0.8)); whose.calledBy(whose.at - 0.8 * RATE); await feed(whose, say(0, 1)); await feed(whose, say(2, 4)); await feed(whose, say(0, 1));
  const rest = say(3, 4); assert.equal(await feed(whose, rest), 0); assert.equal((await whose.only(rest, whose.at - rest.length)).theirs, 0);
});
