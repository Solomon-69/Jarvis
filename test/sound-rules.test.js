// "When I clap, pause the video" (src/agent/sound-rules.js).
import test from "node:test";
import assert from "node:assert/strict";
import { SoundRules, aboutSound, soundPlan, soundWords } from "../src/agent/sound-rules.js";
import { Live } from "../src/agent/live/live.js";

test("a wish about a sound is understood in the ways people say it", () => {
  const cases = [
    ["When I clap, pause the video.", "clap", "pause the video", 1, false], ["Whenever I clap my hands pause the music", "clap", "pause the music", 1, false],
    ["Pause the video when I clap", "clap", "Pause the video", 1, false], ["Jarvis, every time I snap my fingers, scroll down", "snap", "scroll down", 1, false],
    ["When I clap twice, open Notes", "clap", "open Notes", 2, false], ["The next time I whistle, turn the volume down", "whistle", "turn the volume down", 1, true],
    ["If I knock on the table, go back", "knock", "go back", 1, false], ["When I click my fingers then play the video", "snap", "play the video", 1, false],
    ["From now on when I clap, mute the sound", "clap", "mute the sound", 1, false], ["When you hear a clap, pause it", "clap", "pause it", 1, false],
    ["When the doorbell rings, pause the video", "doorbell", "pause the video", 1, false], ["When I hear a whistle, pause the video", "whistle", "pause the video", 1, false],
  ];
  for (const [said, sound, words, times, once] of cases) assert.deepEqual(soundWords(said)?.add, { sound, words, times, once }, said);
});

test("other sentences are left alone", () => {
  for (const said of ["When I open Safari, go to YouTube", "Click Save", "Pause the video", "Play a video of people clapping", "Search for how to clap", "Tap the Save button", "Every time I go on Wikipedia, open the contents page", "When I clap"])
    assert.equal(soundWords(said), null, said);
});

test("it can be ended, for one sound or for all, and asked about", () => {
  for (const said of ["Stop listening for claps", "Stop reacting to my clap", "Forget the clap", "Turn off the clap thing", "Don't react to claps any more"]) assert.deepEqual(soundWords(said), { drop: "clap" }, said);
  assert.deepEqual(soundWords("Stop listening for sounds"), { drop: "all" });
  assert.deepEqual(soundWords("What sounds are you listening for?"), { list: true });
  assert.equal(soundWords("Stop the video"), null);
});

test("the words are done at the sound, once per sound, and what cannot be undone never is", () => {
  let now = 10_000; const did = [], told = [];
  const s = new SoundRules({ run: (w) => did.push(w), tell: (r) => told.push(r.length), now: () => now });
  assert.match(s.add({ sound: "clap", words: "pause the video" }), /^ok: Whenever I hear a clap: pause the video/);
  assert.equal(s.heard("whistle"), null);
  s.heard("clap"); now += 300; s.heard("clap"); assert.equal(did.length, 1, "an echo of the same clap");
  now += 3000; s.heard("clap"); assert.equal(did.length, 2);
  assert.match(s.add({ sound: "snap", words: "delete this email" }), /^error/);
  assert.match(s.add({ sound: "snap", words: "send the message" }), /^error/);
  s.drop("clap"); assert.equal(s.heard("clap"), null); assert.deepEqual(told, [1, 0]);
});

test("two claps are two, and next time is one time", () => {
  let now = 10_000; const did = [];
  const s = new SoundRules({ run: (w) => did.push(w), now: () => now });
  s.add({ sound: "clap", words: "open Notes", times: 2 });
  s.heard("clap"); assert.equal(did.length, 0); now += 500; s.heard("clap"); assert.equal(did.length, 1);
  now += 5000; s.heard("clap"); now += 4000; s.heard("clap"); assert.equal(did.length, 1, "too far apart");
  s.add({ sound: "whistle", words: "go back", once: true });
  now += 5000; s.heard("whistle"); now += 5000; s.heard("whistle"); assert.equal(did.length, 2);
});

test("nothing is done while the sentence is still being said", () => {
  assert.ok(aboutSound("Pause the video when I clap")); assert.ok(aboutSound("When I clap, pause")); assert.ok(!aboutSound("Pause the video"));
  const did = [], live = new Live({ act: async (c) => { did.push(c); return { ok: true, text: "" }; } });
  live.heard("t", "When I clap, open Notes and open Safari"); live.heard("t", "When I clap, open Notes and open Safari", { final: true });
  assert.equal(did.length, 0); assert.equal(live.settle("When I clap, open Notes and open Safari"), null);
  assert.equal(soundPlan("When I clap, open Notes").rounds[0][0].name, "sound_rule");
});

test("a film, a bookmark or a borrowed book is no permission to delete or to pay", async () => {
  const { SAID_DELETE, SAID_PAY } = await import("../src/rules/words.js");
  for (const w of ["pause the video", "clearly the best one", "what did I borrow", "bookmark this page", "open my books"]) { assert.ok(!SAID_DELETE.test(w), w); assert.ok(!SAID_PAY.test(w), w); }
  for (const w of ["vide la corbeille", "vider le panier", "videz-la", "borra el archivo", "clear the list", "delete it"]) assert.ok(SAID_DELETE.test(w), w);
  for (const w of ["book the table", "buy it"]) assert.ok(SAID_PAY.test(w), w);
});

test("a sound never submits, clears, tells or throws anything away", () => {
  const r = new SoundRules({ run() {} });
  for (const words of ["submit the form", "tweet it", "clear the inbox", "tell Sam I am late", "donate ten euros", "throw it away", "empty the trash", "press Allow and confirm"]) assert.match(r.add({ sound: "clap", words }), /^error/, words);
  for (const words of ["pause the video", "next slide", "turn the volume down", "open Reminders"]) assert.match(r.add({ sound: "clap", words }), /^ok/, words);
});

test("ending it waits for the whole sentence too: half of it once went to the agent", async () => {
  const { aboutSound } = await import("../src/agent/sound-rules.js");
  for (const t of ["Stop listening", "Stop listening for the club.", "Hey Jarvis, stop listening for sounds", "don't react to the clap"]) assert.ok(aboutSound(t), t);
  for (const t of ["stop the video", "listen to music", "don't wait for me, open Notes".replace("wait", "stop")]) assert.ok(!aboutSound(t), t);
});

test("what Jarvis cannot do alone is prepared by somebody who looks at the screen, never at the sound", async () => {
  const { runSoundRule, wantsSound } = await import("../src/agent/sound-rules.js");
  const can = (w) => /^(?:pause|press )/.test(w), did = [], warm = [], s = new SoundRules({ run: (w) => did.push(w), can, warm: (on) => warm.push(on) });
  assert.equal(soundPlan("when I clap, go to the funny part", { can }), null);
  assert.ok(soundPlan("when I clap, pause", { can }));
  assert.ok(wantsSound([{ role: "user", content: "when I clap, go to the funny part" }]));
  assert.match((await runSoundRule({ sound: "clap", words: "go to the funny part" }, { rules: s })).text, /^error: Jarvis cannot do/);
  assert.match((await runSoundRule({ sound: "clap", words: "press Chapter 3", said: "go to the funny part" }, { rules: s })).text, /clap: go to the funny part/);
  assert.deepEqual(warm, [true]); s.heard("clap"); assert.deepEqual(did, ["press Chapter 3"]);
  assert.match((await runSoundRule({ sound: "clap", words: "press Send", said: "send the message" }, { rules: s })).text, /^error: I do not tie/);
  s.drop(); assert.equal(warm.at(-1), false);
});
