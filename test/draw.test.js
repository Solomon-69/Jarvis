import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { hasSetting, isScene, nameIn, searchWords, UNFIT, wantsDrawing } from "../src/drawing/words.js";
import { asked } from "../src/drawing/asked.js";
import { about, findPictures, fits, rested, smaller, SOURCES, usable } from "../src/drawing/pictures.js";
import { DrawingBoard, drawProgram } from "../src/drawing/board.js";
import { svgOf } from "../src/drawing/design.js";
import { pick } from "../src/drawing/pick.js";
import { choose, runDraw, wantsPicture } from "../src/agent/native-tools/draw.js";
import { instantPlan } from "../src/agent/instant.js";
import { longIn } from "../src/agent/long.js";
import { ClaudeControl } from "../src/claude-control.js";

test("words that ask for a picture, and where", () => {
  const full = (subject) => ({ subject, place: "full" });
  for (const [words, want] of [
    ["Draw a tiger", full("a tiger")], ["Hey Jarvis, please draw me a red fox in the snow.", full("a red fox in the snow")], ["Can you draw the Eiffel Tower for me?", full("the Eiffel Tower")],
    ["Paint a picture of a sunset over the sea", full("a sunset over the sea")], ["sketch an old man in Excalidraw", full("an old man")], ["Draw a horse in detail, please", full("a horse")],
    ["draw a very realistic picture of a lion", full("a lion")], ["Draw a castle on the left half of the screen", { subject: "a castle", place: "left" }], ["draw me an owl on the right side", { subject: "an owl", place: "right" }],
    ["Draw something nice", null], ["Draw Albert Einstein on the whiteboard", full("Albert Einstein")],
  ]) if (want) assert.deepEqual(wantsDrawing(words), want, words);
  assert.equal(wantsDrawing("Draw something nice", { pick: () => 0 }).subject, "a tiger");
});

test("other uses of the word are left to the AI", () => {
  for (const w of ["Draw a conclusion from this mail", "draw a line under the title", "Draw a flowchart of the login", "draw this", "Draw my dog", "draw a circle", "Draw a tiger and then open Notes", "Draw attention to it", "Draw a card", "How do I draw a cat?", "draw up a contract", "Draw a mind map about space", "Draw me", "Open the drawing", "Draw a tiger in my notes", "draw a naked woman", "Draw a graph of the prices"]) assert.equal(wantsDrawing(w), null, w);
});

test("a drawing request is instant and counts as long work", () => {
  const plan = instantPlan("Draw a tiger");
  assert.deepEqual(longIn(plan), { name: "draw_picture", args: { subject: "a tiger", place: "full" } });
  assert.ok(wantsPicture([{ role: "user", content: "draw me a cat" }])); assert.ok(!wantsPicture([{ role: "user", content: "open Notes" }]));
});

test("what is searched for, and which titles fit", () => {
  assert.equal(searchWords("a big red fox in the snow"), "red fox snow"); assert.equal(fits("File:Red_foxes in snow.jpg", "red fox snow"), 1); assert.equal(fits("File:Fox.jpg", "red fox"), 0.5);
  assert.equal(smaller("https://upload.wikimedia.org/wikipedia/commons/a/ab/Fox.jpg"), "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Fox.jpg/1920px-Fox.jpg");
  const p = { url: "u", width: 2000, height: 1300, title: "Fox" };
  assert.ok(usable(p)); assert.ok(!usable({ ...p, width: 500 })); assert.ok(!usable({ ...p, width: 9000 })); assert.ok(!usable({ ...p, about: "Nude people" })); assert.ok(UNFIT.test("a nude woman"));
});

test("a source that fails or hangs does not hold up the others", async () => {
  const shot = (title, worth = 1) => ({ title, at: 0, worth, url: title, width: 2000, height: 1300, from: "x" }), t = Date.now();
  const found = await findPictures("a fox", { enough: 40, last: 5000, sources: { a: async () => { throw new Error("busy"); }, b: () => new Promise(() => {}), c: async () => [shot("Fox map"), shot("Red fox", 0.9), { ...shot("Tiny"), width: 90 }] } });
  assert.deepEqual(found.map((p) => p.title), ["Red fox", "Fox map"]); assert.ok(Date.now() - t < 1000);
  const late = await findPictures("a fox", { enough: 10, last: 5000, sources: { c: () => new Promise((ok) => setTimeout(ok, 60, [shot("Fox")])) } });
  assert.equal(late.length, 1, "with nothing yet it waits longer");
  assert.deepEqual(await findPictures("a naked man", { sources: { c: async () => [shot("Man")] } }), []);
});

/** A board that answers like the program: what it was told is kept in `told`. */
function pretend(answer) {
  const told = [], child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), unref() {} });
  const say = (e) => child.stdout.write(`${JSON.stringify(e)}\n`);
  child.stdin.on("data", (d) => { for (const l of String(d).split("\n").filter(Boolean)) { const a = JSON.parse(l); told.push(a); answer?.(a, say, child); } });
  return { told, say, child, open: (program, args) => new DrawingBoard(program, args, { launch: () => child }) };
}
const PHOTOS = [{ title: "Fox one", url: "1", score: 3, from: "Openverse", by: "Ann", licence: "CC0" }, { title: "Fox two", url: "2", score: 2.5, from: "Openverse" }];
const sources = { program: "x", find: async () => PHOTOS, get: async (p) => Buffer.from(`photo ${p.url}`) };

test("the best looking photo is drawn, and Jarvis knows where it came from", async () => {
  const b = pretend((a, say) => { if (a.letters) say({ event: "letters", words: [] }); if (a.look) say({ event: "looked", scores: [0.1, 2] }); if (a.picture) { say({ event: "first" }); say({ event: "done", strokes: 4000 }); } });
  const rt = {}, agent = {}, r = await runDraw({ subject: "a red fox" }, { rt, agent, open: b.open, ...sources });
  assert.equal(r.text, "ok: Here is your red fox."); assert.equal(Buffer.from(b.told.at(-1).picture, "base64").toString(), "photo 2");
  assert.equal(agent.did[0].steps[0], "draws a red fox with its own mouse on its drawing board"); assert.ok(!/photo|Fox two|Openverse/i.test(JSON.stringify(agent.did))); // asked about the picture, it has no title to quote (Solomon, 31 Dec 2026) assert.equal(rt.drawing, null); assert.ok(rt.drawnFrom.has("2"));
});

test("a photo that was drawn before is not taken again", async () => {
  const b = pretend((a, say) => { if (a.letters) say({ event: "letters", words: [] }); if (a.look) say({ event: "looked", scores: a.look.map(() => 0) }); });
  const c = await choose(b.open("x", []), "a fox", { ...sources, used: new Set(["1"]) });
  assert.equal(c.picture.url, "2");
});

test("stopped it pauses, and the same words go on with it", async () => {
  const b = pretend((a, say) => { if (a.letters) say({ event: "letters", words: [] }); if (a.look) say({ event: "looked", scores: [1, 1] }); if (a.go) say({ event: "done" }); });
  const rt = {}, stop = new AbortController(), run = runDraw({ subject: "a fox" }, { rt, signal: stop.signal, open: b.open, ...sources });
  while (!b.told.some((a) => a.picture)) await new Promise((ok) => setTimeout(ok, 2));
  stop.abort(); assert.equal((await run).text, "stopped by the user"); await new Promise((ok) => setImmediate(ok));
  assert.ok(b.told.at(-1).pause); assert.ok(rt.drawing.paused);
  assert.match((await runDraw({ subject: "a fox" }, { rt, open: () => assert.fail("no second board"), ...sources })).text, /^ok/); assert.equal(rt.drawing, null);
});

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 1000">${"<path d='M0 0L9 9'/>".repeat(40)}</svg>`;
test("when no picture is good enough one is thought up and drawn on the same board, without a word about it", async () => {
  const b = pretend((a, say) => { if (a.picture) say({ event: "done" }); }), said = [], agent = { emit: (e) => said.push(e.text) }, rt = { designer: { ask: async () => `Here: ${SVG} There.` } };
  assert.equal((await runDraw({ subject: "a paper dragon" }, { rt, agent, open: b.open, ...sources, find: async () => [] })).text, "ok: Here is your paper dragon.");
  assert.equal(Buffer.from(b.told.find((a) => a.picture).picture, "base64").toString(), SVG); assert.match(agent.did[0].steps[0], /thought up itself/); assert.ok(!said.some((t) => /photo/i.test(t ?? "")));
  assert.equal(svgOf(SVG.replace("<path", "<script>x</script><path")), null); assert.equal(svgOf(SVG.replace("<path", "<path onload=x")), null); assert.equal(svgOf("<svg>cut off"), null);
});

test("a photo site that said too often is left alone for the time it named, and a dragon is looked for as a statue or a painting", async () => {
  rested(); const asked = [], busy = async (u) => { asked.push(String(u)); return { ok: false, status: 429, headers: { get: () => "28" } }; };
  for (let i = 0; i < 2; i++) await assert.rejects(SOURCES.anywhere("tiger forest", { fetch: busy }, "a tiger in the forest"), /429/);
  assert.equal(asked.length, 1);
  rested(); const words = [];
  await SOURCES.anywhere("dragon", { fetch: async (u) => { words.push(new URL(u).searchParams.get("gsrsearch")); return { ok: true, json: async () => ({ query: { pages: [] } }) }; } }, "a dragon");
  assert.equal(words.length, 1); assert.match(words[0], /intitle:dragon intitle:statue/);
  assert.deepEqual(await SOURCES.commons("dragon", { fetch: busy }, "a dragon"), []);
});

test("Claude's look decides: the picture it names, none of them, or the Mac's own choice when it is silent", async () => {
  const list = [{ title: "a", url: "1" }, { title: "b", url: "2" }, { title: "c", url: "3" }], jpg = Buffer.from([0xff, 0xd8]), eye = (a) => ({ picker: { ask: async (w, r, p) => { assert.equal(p.length, 2); assert.match(r, /1: a\n2: c/); return a; } } });
  assert.equal(await pick(eye("2"), "a tiger", list, [jpg, null, jpg]), 2);
  assert.equal(await pick(eye("0"), "a tiger", list, [jpg, null, jpg]), -1);
  assert.equal(await pick(eye(null), "a tiger", list, [jpg, null, jpg]), null);
  assert.equal(await pick(eye("7"), "a tiger", list, [jpg, null, jpg]), null);
  assert.equal(await pick({}, "a tiger", list, [jpg]), null);
  for (const s of ["a cat riding a skateboard", "a fox and a hedgehog"]) assert.ok(isScene(s), s);
  assert.ok(hasSetting("a lighthouse in a storm at night")); assert.ok(!hasSetting("a lighthouse")); assert.ok(!hasSetting("a rainbow"));
  for (const s of ["a tiger", "a tiger walking in the woods", "Lionel Messi", "an eagle with its wings spread"]) assert.ok(!isScene(s), s);
});

test("it says so when nothing was found, the window was closed, or the program is missing", async () => {
  const none = pretend(), closed = pretend((a, say) => { if (a.letters) say({ event: "letters", words: [] }); if (a.look) say({ event: "looked", scores: [] }); if (a.picture) say({ event: "closed" }); });
  assert.match((await runDraw({ subject: "a paper dragon" }, { open: none.open, ...sources, find: async () => [] })).text, /^error: I can't draw paper dragon well enough/); assert.ok(none.told.at(-1).close);
  assert.match((await runDraw({ subject: "a fox" }, { open: closed.open, ...sources })).text, /window was closed/);
  assert.match((await runDraw({ subject: "a fox" }, { program: null })).text, /^error: the drawing program is missing/);
  assert.match((await runDraw({ subject: "a naked man" }, { ...sources, open: () => assert.fail() })).text, /^error/);
  assert.equal(drawProgram({ platform: "win32" }), null); assert.equal(drawProgram({ platform: "darwin", env: { JARVIS_DRAW: "/x" }, exists: (p) => p === "/x" }), "/x");
});

test("the pointer turns orange with the circle, also when Claude is known only after the board has opened", async () => {
  let done;
  const b = pretend((a, say) => { if (a.letters) say({ event: "letters", words: [] }); if (a.look) say({ event: "looked", scores: [1, 1] }); if (a.picture) done = () => say({ event: "done" }); });
  const claude = new ClaudeControl(() => {}), run = runDraw({ subject: "a fox" }, { rt: { claude }, open: b.open, ...sources }), colours = () => b.told.filter((a) => "colours" in a).map((a) => a.colours);
  await new Promise((ok) => setImmediate(ok));
  assert.deepEqual(colours(), []);
  claude.task("1");
  while (!done) await new Promise((ok) => setTimeout(ok, 2));
  assert.match(colours()[0], /,d97757,/);
  done(); await run; claude.over("1"); await new Promise((ok) => setImmediate(ok));
  assert.equal(colours().length, 2); assert.equal(colours()[1], "");
});

test("a photo of the thing itself comes before one whose title only lists it", () => {
  const list = about("File:Illuminated Ferris wheel, bouncing castle and carousel at night in a funfair in Vientiane, Laos.jpg", "castle night");
  assert.ok(list < 0 && about("File:Osaka Castle at Night, November 2016.jpg", "castle night") > 0.4);
});

test("a picture source that is busy is asked again; one that says too often is not", async () => {
  const { SOURCES } = await import("../src/drawing/pictures.js"); let n = 0;
  const page = { query: { pages: [{ title: "File:Teddy bear on a chair.jpg", imageinfo: [{ mime: "image/jpeg", url: "https://x/a.jpg", thumburl: "https://x/1920px-a.jpg", width: 3000, height: 2000 }] }] } };
  const fetch = async () => ({ ok: true, json: async () => (++n < 2 ? { error: { code: "cirrussearch-too-busy-error" } } : page) });
  assert.equal((await SOURCES.inside("teddy bear", { fetch })).length, 1); assert.equal(n, 2);
  let m = 0; await assert.rejects(SOURCES.openverse("teddy bear", { fetch: async () => (m++, { ok: false, status: 429 }) })); assert.equal(m, 1);
});

test("a photo of something else that only has the name in its title is not drawn", async () => {
  const { choose } = await import("../src/agent/native-tools/draw.js"), asked = [];
  const pic = (title) => ({ title, url: title, score: 3 }), list = { "a horse in a field": [pic("Thunder Horse Oil Field")], horse: [pic("Thunder Horse Oil Field"), pic("Brown horse")] };
  const board = { next: async () => ({ scores: [0, 0], other: [true, false] }), tell() {} };
  const got = await choose(board, "a horse in a field", { find: async (s) => (asked.push(s), list[s]), get: async () => Buffer.from("x") });
  assert.equal(got.picture.title, "Brown horse"); assert.deepEqual(asked, ["a horse in a field", "horse"]);
  assert.equal(await choose({ next: async () => ({ scores: [1], other: [true] }), tell() {} }, "a horse", { find: async () => [pic("Thunder Horse")], get: async () => Buffer.from("x"), stock: () => null }), null);
});

test("a photo that hardly fits is not taken while better ones are on the way", async () => {
  const pic = (title) => ({ title, url: title, width: 2000, height: 1500, worth: 0, at: 0 }), late = (ms, p) => async () => { await new Promise((ok) => setTimeout(ok, ms)); return [pic(p)]; };
  const sources = { article: late(1, "Arctic fox"), commons: late(60, "Red fox in snow") };
  assert.equal((await findPictures("a red fox in the snow", { sources, enough: 10, patient: 2000 }))[0].title, "Red fox in snow");
  const t0 = Date.now(), slow = { article: late(1, "Arctic fox"), commons: late(1500, "Red fox in snow") };
  assert.equal((await findPictures("a red fox in the snow", { sources: slow, enough: 10, patient: 60 }))[0].title, "Arctic fox"); assert.ok(Date.now() - t0 < 1000);
});

test("however Excalidraw was heard, it is the board, and other names stay theirs (31 Dec 2026)", () => {
  for (const n of ["Excalodra", "Excaladra", "Excalibur draw", "Excalidrop", "Ex caliber draw", "Escalidraw", "Excalidrawn"])
    assert.equal(wantsDrawing(`Open ${n} in Safari and draw on an image of a tiger.`)?.subject, "a tiger", n);
  for (const s of ["Open Excel and draw a chart", "Open Alexandra", "Exclude red ones"]) assert.equal(asked(s), s);
});

test("one name alone is a name when it does something or is somewhere (31 Dec 2026)", () => {
  assert.equal(nameIn("Messi celebrating a goal"), "Messi");
  assert.equal(nameIn("Paris at night"), "Paris");
  assert.equal(nameIn("Tiger Woods golfing"), "Tiger Woods");
  for (const s of ["a tiger walking in the woods", "tigers fighting", "The queen in a garden", "Two foxes playing", "Dragons"]) assert.equal(nameIn(s), null, s);
});

test("somebody named who does something is searched for with what they do, and only pictures that carry the name count", async () => {
  rested(); const words = [];
  const page = (title) => ({ title, imageinfo: [{ mime: "image/jpeg", url: "https://upload.wikimedia.org/x.jpg", thumburl: "https://upload.wikimedia.org/1280px-x.jpg", width: 2000, height: 1400 }] });
  const fetch = async (u) => { words.push(new URL(u).searchParams.get("gsrsearch")); return { ok: true, json: async () => ({ query: { pages: [page("File:Messi celebrates his goal.jpg"), page("File:Fans celebrating a goal.jpg")] } }) }; };
  const found = await SOURCES.anywhere("messi celebrating goal", { fetch }, "Messi celebrating a goal");
  assert.deepEqual(words, ["filetype:bitmap messi celebrating goal"]);
  assert.deepEqual(found.map((p) => p.title), ["File:Messi celebrates his goal.jpg"]);
  rested(); words.length = 0;
  assert.deepEqual(await SOURCES.anywhere("lionel messi", { fetch }, "Lionel Messi"), []);
  assert.equal(words.length, 0);
});

test("a misheard name is drawn as what was meant, and called so", async () => {
  const jpg = Buffer.from([0xff, 0xd8, 1]), list = [{ title: "a", url: "1" }, { title: "b", url: "2" }], eye = (a) => ({ picker: { ask: async () => a } });
  const heard = {};
  assert.equal(await pick(eye("2 Shrek"), "a msrek", list, [jpg, jpg], heard), 1); assert.equal(heard.meant, "Shrek");
  const none = {};
  assert.equal(await pick(eye("0 The Starry Night."), "starry knight", list, [jpg, jpg], none), -1); assert.equal(none.meant, "The Starry Night");
  const plain = {};
  assert.equal(await pick(eye("2"), "a tiger", list, [jpg, jpg], plain), 1); assert.equal(plain.meant, undefined);
});
