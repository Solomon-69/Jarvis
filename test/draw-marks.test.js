// Solomon, 1 January 2027: a drawing carried "iStock, Credit: …" from the photo it was drawn after. Never again, whoever sells the picture.
import { remembered } from "../src/agent/native-tools/draw.js";
import { wakeReader } from "../src/drawing/board.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromAgency, markIn, isClean } from "../src/drawing/marks.js";
import { usable, SOURCES } from "../src/drawing/pictures.js";
import { PICK_PROMPT } from "../src/drawing/pick.js";
import { choose } from "../src/agent/native-tools/draw.js";

const big = { width: 1600, height: 1000, title: "Boy at a desk" };
test("a picture from an agency is never taken, by its address, its page or its title", () => {
  for (const p of [{ url: "https://media.istockphoto.com/id/1/photo.jpg" }, { url: "https://media.gettyimages.com/a.jpg" }, { url: "https://www.shutterstock.com/z.jpg" }, { url: "https://c8.alamy.com/comp/J41.jpg" },
    { url: "https://t3.ftcdn.net/jpg/1.jpg" }, { url: "https://x.org/a.jpg", from: "dreamstime.com" }, { url: "https://x.org/a.jpg", title: "Boy writing Stock Photo - Alamy" }, { url: "https://thumbs.123rf.com/a.jpg" }, { url: "https://x.org/a.jpg", small: "https://img.freepik.com/a.jpg" }]) {
    assert.ok(fromAgency(p), JSON.stringify(p)); assert.ok(!usable({ ...big, ...p }));
  }
  for (const title of ["Stockholm at night", "A laughing stock dove", "Woman stocking shelves", "Yoda"]) assert.ok(usable({ ...big, title, url: "https://upload.wikimedia.org/a.jpg" }), title);
});
test("a mark is told from letters that belong to the thing", () => {
  for (const l of [["iStock", "Credit: JUN LI"], ["Credit: JUN LI"], ["#103729376", "Adobe Stock"], ["drenmstime.com"], ["Image ID: 2KJYC9W", "www.x"], ["© Ann Smith"], ["Anna Lee Photography"], ["PROOF", "proof", "Proof"]]) assert.ok(markIn(l), l.join());
  for (const l of [[], ["STOP"], ["STAR WARS"], ["Titanic", "LIVERPOOL"], ["TAXI", "TAXI"], ["10", "10", "10"]]) assert.equal(markIn(l), null, l.join());
});
const board = (read) => { let told; return { closed: false, tell: (m) => { told = m; }, next: async (e) => { await null; return e === "looked" ? { scores: [3, 2, 1] } : read(Buffer.from(told.letters, "base64").toString()) ?? new Promise(() => {}); } }; };
test("the picture that is read as marked is left for the next one, and nothing marked is drawn when all are", async () => {
  const find = async () => [1, 2, 3].map((n) => ({ title: `Boy ${n}`, url: `${n}`, score: 4 - n, from: "x.org", web: true })), get = async (p) => Buffer.from(`photo ${p.url}`);
  const c = await choose(board((p) => ({ words: p === "photo 1" ? ["iStock"] : [] })), "a boy at a desk", { find, get });
  assert.equal(c.picture.url, "2");
  const none = await choose(board(() => ({ words: ["Getty Images"] })), "a boy at a desk", { find, get, stock: () => null });
  assert.ok(!none?.bytes);
});
test("one from the open web that cannot be read is left; one from a free store is taken", async () => {
  const dumb = board(() => null);
  assert.equal(await isClean(dumb, { web: true }, Buffer.from("x"), { wait: 5 }), false);
  assert.equal(await isClean(dumb, { from: "Openverse" }, Buffer.from("x"), { wait: 5 }), true);
});
test("when agencies fill the web's answer, the pictures that are free to use are asked for too", async () => {
  const entry = (host) => `<a class="iusc" m="${JSON.stringify({ murl: `https://${host}/a.jpg`, turl: "https://th.bing.com/1", purl: `https://${host}/p`, t: "Boy at a desk" }).replace(/"/g, "&quot;")}" href="/x?exph=1000&amp;expw=1600"></a>`, asked = [];
  const fetch = async (u) => { asked.push(String(u)); return { ok: true, text: async () => entry(/license/.test(u) ? "flickr.com" : "www.alamy.com") }; };
  const found = (await SOURCES.web("boy desk", { fetch }, "a boy at a desk")).filter(usable);
  assert.equal(asked.length, 2); assert.deepEqual(found.map((p) => p.from), ["flickr.com"]);
});
test("whoever chooses is told to refuse every watermark", () => assert.match(PICK_PROMPT, /never taken, and neither is one with a watermark/));

test("the reader of letters is made ready when Jarvis starts, and only by Jarvis's own helper", () => {
  const ran = [], said = [], child = { on(what, f) { this[what] = f; return this; }, unref() {} };
  assert.equal(wakeReader({ program: "/none", there: () => false, run: () => assert.fail("nothing to run") }), null);
  wakeReader({ program: "/own", there: () => true, run: (...a) => { ran.push(a); return child; }, log: (m) => said.push(m) });
  assert.deepEqual(ran[0].slice(0, 2), ["/own", ["--wake"]]);
  child.exit(0); assert.match(said[0], /is awake after \d+ ms/);
});

test("agency pictures in a list kept by an earlier version are never used; the search is made again", async () => {
  const agency = { url: "https://media.istockphoto.com/a.jpg" }, good = { url: "https://upload.wikimedia.org/b.jpg" };
  let asked = 0; const find = async () => { asked++; return [good]; };
  assert.deepEqual(await remembered({ keptPictures: () => [["a boy", [agency]]] }, find)("a boy", {}), [good]); assert.equal(asked, 1);
  assert.deepEqual(await remembered({ keptPictures: () => [["a boy", [agency, good]]] }, find)("a boy", {}), [good]); assert.equal(asked, 1);
});

test("an agency's name is seen in an address, however its words are joined", () => {
  for (const n of ["Saguaro_Cactus_Adobe_Stock_by_Someone-scaled.jpg", "cactus-getty-images-1.jpg", "x%20shutter%20stock.jpg", "a+stock+photo.png"]) assert.ok(fromAgency({ url: `https://a.org/${n}` }), n);
  for (const n of ["livestock-farm.jpg", "rolling-stock.jpg", "Stockholm_photo.jpg", "woodstock.jpg"]) assert.ok(!fromAgency({ url: `https://a.org/${n}` }), n);
});

// 1 January 2027: "a red tractor" became a poster, "50 years, red row crop tractors", with four tractors on it.
test("a poster or a collage is only drawn after when nothing better is there, or when lettering was asked for", async () => {
  const find = async () => [1, 2].map((n) => ({ title: `Tractor ${n}`, url: `${n}`, score: 3 - n, from: "x.org" })), get = async (p) => Buffer.from(`photo ${p.url}`);
  const poster = ["50 YEARS", "RED ROW CROP TRACTORS"], one = (all) => board((p) => ({ words: all || p === "photo 1" ? poster : ["FARMALL"] }));
  assert.equal((await choose(one(false), "a red tractor", { find, get })).picture.url, "2");
  assert.equal((await choose(one(true), "a red tractor", { find, get })).picture.url, "1");
  assert.equal((await choose(one(false), "a tractor poster", { find, get })).picture.url, "1");
});
