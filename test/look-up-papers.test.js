// look-up/papers.js: a price list that a place keeps only as a PDF.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { asSaid, paperText, priceList } from "../src/agent/look-up/papers.js";

const BASE = "https://www.hrad.cz/en/visitors/tickets", a = (href, label) => `<a href="${href}">${label}</a>`;
test("the price list is found, in English before others, and only when a price is missing", () => {
  const html = a("/file/cenik_cz.pdf", "Ceník") + a("/file/cenik-vstupu_a3_en.pdf", "Price list in English language") + a("/file/conditions.pdf", "Conditions of tickets");
  assert.equal(priceList(html, BASE, ["adult ticket price"]), "https://www.hrad.cz/file/cenik-vstupu_a3_en.pdf");
  assert.equal(priceList(html, BASE, ["opening hours"]), null);
  assert.equal(priceList(html, BASE, ["price"], new Set(["https://www.hrad.cz/file/cenik-vstupu_a3_en.pdf"])), "https://www.hrad.cz/file/cenik_cz.pdf");
});
test("no other site, no plain http, nothing for groups or the press", () => {
  for (const html of [a("https://other.example/prices.pdf", "Price list"), a("http://www.hrad.cz/prices.pdf", "Price list"), a("/groups-prices.pdf", "Prices"), a("/map.pdf", "Map"), a("/prices.html", "Prices")]) assert.equal(priceList(html, BASE, ["price"]), null, html);
});
const answer = (data, more = {}) => async () => ({ ok: true, url: BASE, headers: new Headers(more.headers), body: (async function* () { yield Buffer.from(data); })(), ...more.r });
const left = () => readdirSync(tmpdir()).filter((f) => f.startsWith("jarvis-paper-")).length;
test("its words come back and the file is gone; what is no PDF, too large or from elsewhere is not read", async () => {
  let reads = 0; const read = async () => { reads++; return { text: "Adult 450 CZK" }; }, url = "https://www.hrad.cz/p.pdf";
  assert.equal(await paperText(url, { get: answer("%PDF-1.6 x"), read }), "Adult 450 CZK"); assert.equal(left(), 0);
  assert.equal(await paperText(url, { get: answer("<html>"), read }), ""); assert.equal(await paperText(url, { get: answer("%PDF-", { headers: { "content-length": "99000000" } }), read }), "");
  assert.equal(await paperText(url, { get: answer("%PDF-", { r: { url: "https://evil.example/p.pdf" } }), read }), ""); assert.equal(await paperText(url, { get: async () => { throw new Error("no net"); }, read }), "");
  assert.equal(reads, 1); assert.equal(left(), 0);
});
test("headings and amounts stay in their order", () => assert.equal(asSaid("ADULT DISCOUNT FAMILY\n•\nMAIN CIRCUIT\n450 CZK 300 CZK 950 CZK"), "ADULT DISCOUNT FAMILY; MAIN CIRCUIT; 450 CZK 300 CZK 950 CZK"));
