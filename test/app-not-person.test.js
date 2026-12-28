// "Open Safari" heard as "phone Asaf" (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { appNotPerson, callsUnasked } from "../src/agent/app-not-person.js";

const find = (n) => ["Safari", "Notes", "Maps", "Music", "Mail", "Calendar", "Messages", "Spotify", "WhatsApp", "Preview"].find((a) => a.toLowerCase() === String(n).toLowerCase()) ?? null;
test("a person who is an app, when the rest belongs to an app", () => {
  for (const s of ["phone Asaf and play GeoGuessr", "Phone a Safari and play GeoGuessr", "Call Safari and play GeoGuessr", "Open Asaf and play GeoGuessr", "phone Asafi and go to YouTube"]) assert.equal(appNotPerson(s, find).toLowerCase().replace(/ (and .*)$/, ""), "open safari", s);
  assert.match(appNotPerson("call Spotify and play some jazz", find), /^open Spotify and play some jazz$/);
});
test("a call stays a call", () => {
  for (const s of ["phone Asaf", "Call Mum and tell her I'm late", "Phone Sophie and ask her for the number", "call Matt and play it on speaker", "Open Safari and play GeoGuessr", "ring Dave and then open the garage"]) assert.equal(appNotPerson(s, find), s);
});
test("Contacts and Phone stay shut when nobody is to be called", () => {
  assert.equal(callsUnasked("Contacts", "open Safari and play GeoGuessr"), true); assert.equal(callsUnasked("Phone", "phone Asaf"), false); assert.equal(callsUnasked("Safari", "open Safari"), false);
});
test("GeoGuessr by its sound", async () => {
  const { heardNames } = await import("../src/agent/plain-speech.js");
  for (const w of ["Giogusa", "GeoGooser", "Giagusa", "Geodusa", "Geogooser", "Geo guesser", "G guesser"]) assert.match(heardNames(`Open Safari and play ${w}.`), /^Open Safari and play GeoGuessr\.$/i, w);
  assert.equal(heardNames("play Geology for kids"), "play Geology for kids");
});
