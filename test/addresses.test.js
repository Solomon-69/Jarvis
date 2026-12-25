import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { forgetAddresses, guessed, heard } from "../src/agent/addresses.js";

const typing = (a) => ({ app: "Mail", steps: [{ menu: "File > New Message" }, { type: a, into: "To:" }] });
beforeEach(forgetAddresses);

test("an address nobody said and nothing showed is not typed", () => {
  heard("From: Ann Lee <ann.lee.fr@mail.com>");
  assert.deepEqual(guessed(typing("ann.lee@mail.com")), ["ann.lee@mail.com"]);
});
test("said by the person, or read in a window: it may be used, in any case of letters", () => {
  heard("Write to Bob@Shop.co.uk.", [{ text: "22 text Value: ann.lee.fr@mail.com" }]);
  assert.deepEqual(guessed(typing("bob@shop.co.uk")), []);
  assert.deepEqual(guessed(typing("Ann.Lee.fr@mail.com, bob@shop.co.uk")), []);
});
test("addresses kept free for samples may stand in a form", () => assert.deepEqual(guessed(typing("jane@example.com")), []));
test("words with an at sign that are no address pass", () => assert.deepEqual(guessed({ steps: [{ type: "meet @ 5, @anna" }] }), []));
