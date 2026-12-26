// What the review of 26 Dec 2026 (night) found: parts of a request lost, words changed, and harmless words that closed something.
import test from "node:test";
import assert from "node:assert/strict";
import { leftOut, passes, sorted } from "../src/agent/understand.js";
import { heardNames, plainSpeech } from "../src/agent/plain-speech.js";
import { answerFor } from "../src/agent/native-tools/close-all.js";
import { manyPlan } from "../src/agent/many-apps.js";
import { modelChanged, modelWanted } from "../src/onshape/words.js";
import { siteSearch } from "../src/agent/live/sites.js";
import { overItsVoice } from "../src/agent/voicecmd.js";

test("a part that the understanding leaves out sends the whole request to somebody who thinks", () => {
  const find = () => null;
  assert.equal(sorted(["open Safari"], "open Safari and email Bob that I am late", find), null);
  assert.ok(sorted(["open Calendar", "open Notes"], "so yeah basically just get me my calendar and then notes", find));
  assert.equal(leftOut(["open Notes", "close Notes"], "open notes and then close it"), false); assert.equal(leftOut(["open Notes"], "I was thinking, open notes"), false);
  assert.equal(passes("close Notes", "don't close Notes"), null);
});

test("names are put right only where an app is meant, and only a request loses its wrapping", () => {
  assert.equal(heardNames("write a note saying the clouds are grey"), "write a note saying the clouds are grey"); assert.equal(heardNames("search for cloud gaming"), "search for cloud gaming");
  assert.equal(heardNames("put cloud and Notes side by side"), "put Claude and Notes side by side"); assert.equal(heardNames("open cloud"), "open Claude");
  for (const s of ["he drives a truck", "a service is down", "Java script tutorial"]) assert.equal(plainSpeech(s), s);
  assert.equal(plainSpeech("He drives a s open Safari"), "open Safari"); assert.equal(plainSpeech("Page Arvis, what time is it?"), "what time is it?");
});

test("harmless words close nothing, and a box that would lose something is left alone", () => {
  for (const s of ["clear all", "clear everything", "end all"]) assert.equal(manyPlan(s, () => null), null, s);
  assert.ok(manyPlan("clear all the apps", () => null)); assert.ok(manyPlan("close everything", () => null));
  assert.ok(answerFor({ text: "All sessions will be closed.", buttons: ["OK", "Cancel"] }).stay); assert.ok(answerFor({ text: "Your message will not be sent.", buttons: ["Quit", "Cancel"] }).stay);
  assert.deepEqual(answerFor({ text: "Save password for this site?", buttons: ["Save", "Not Now"] }), { press: "Not Now" });
});

test("a search or a model with more to do is not the whole request", () => {
  assert.equal(siteSearch("search YouTube for cats and send it to Bob"), null); assert.ok(siteSearch("search YouTube for cats and dogs"));
  assert.equal(modelWanted("make a box in Onshape and email it"), null); assert.equal(modelChanged("make it taller and share it", { shape: "cube", sizes: { side: 3 } }), null);
});

test("words of the person over its voice are kept", () => {
  for (const s of ["the second one", "and Notes too", "louder"]) assert.equal(overItsVoice(s, ["Notes is open."]), false, s);
});

test("words that make no part of their own are still to do, and names in a row need no commas", async () => {
  const { Live } = await import("../src/agent/live/live.js"), { planPart } = await import("../src/agent/live/plan.js");
  const live = (did) => new Live({ act: async (c) => { did.push(...c.map((x) => x.args.app)); return { ok: true, text: "" }; }, agent: () => null, plan: (t, at) => planPart(t, at) }), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const a = []; let l = live(a); l.heard("a", "open calculator and add 12.", {}); await wait(700); const s = l.settle("Open calculator and at 12 and 44."); assert.deepEqual(a, ["Calculator"]); assert.equal(s.rest, "at 12 and 44");
  const b = []; l = live(b); l.heard("b", "open notes calendar and safari", { quiet: true }); await wait(500); assert.deepEqual(b, ["Notes", "Calendar", "Safari"]); assert.equal(l.settle("open notes calendar and safari please").rest, "");
  const c = []; l = live(c); l.heard("c", "open notes", { quiet: true }); await wait(400); l.heard("c", "open notes for me please", {}); assert.equal(l.settle("open notes for me please").rest, "");
});
