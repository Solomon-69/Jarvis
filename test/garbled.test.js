import { test } from "node:test";
import assert from "node:assert/strict";
import { DelegateOutcome } from "../src/agent/delegate-verdict.js";
import { sends } from "../src/agent/live/weighty.js";
import { askAgain, garbled, tongue } from "../src/voice/garbled.js";

const BEFORE = ["I volunteer at an animal shelter, and the record cards have all been saved with numbers instead of names.", "What do you call a young rabbit?", "Good news, Rex found a home this morning."];

test("a short question that comes out in another language is asked again, not passed over in silence", () => {
  assert.equal(tongue(BEFORE), "en");
  assert.equal(garbled("Här lägger simbörn.", BEFORE), true);
  assert.deepEqual(new DelegateOutcome().verdict("NOTHING", undefined, ["Här lägger simbörn."], BEFORE), { ok: true, text: "Sorry, I didn't catch that. Can you say it again?", why: null });
  assert.equal(new DelegateOutcome().verdict("NOTHING", undefined, ["Where did you put the keys, Anna?"], BEFORE).code, "nothing");
});

test("names with accents, long sentences and the user's own language are not garbled", () => {
  assert.equal(garbled("How old is Zoë?", BEFORE), false);
  assert.equal(garbled("Open Spotify", BEFORE), false);
  assert.equal(garbled("Quel âge a Simba ?", ["Je travaille dans un refuge et les fiches sont dans le dossier.", "Tu peux les ranger ?"]), false);
  assert.equal(garbled("Här lägger simbörn.", []), false); // nothing said before: the language is not known
  assert.match(askAgain(["Je travaille dans un refuge et les fiches sont dans le dossier."]), /pas compris/);
});

test("a text file, a written message and an order of dates send nothing; a text to somebody does", () => {
  for (const t of ["Now write a text file in the main folder called seniors, listing every animal of seven or older", "Put them in order of date", "write her a short message in TextEdit"]) assert.equal(sends(t), false, t);
  for (const t of ["Text my brother that I'm late", "Send the file to Anna", "Delete the folder", "Order two pizzas", "Message Anna that I'm late", "Buy the book"]) assert.equal(sends(t), true, t);
});

test("an order that is placed is no harmless order", () => {
  for (const t of ["Place the order", "Confirm the order now"]) assert.equal(sends(t), true, t);
});
