// The site's own search bar (src/agent/live/own-search.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { searchedFor, searchHere, searchIn, searchInside } from "../src/agent/live/own-search.js";

const PAGE = "0 standard window YouTube\n\t1 text field Description: smart search field, Value: youtube.com\n\t2 HTML content YouTube\n\t\t3 button Guide\n\t\t4 combo box Description: Search\n\t\t5 button Search\n";
const LATER = "0 standard window Site\n\t1 text field Description: smart search field, Value: site.org\n\t2 HTML content Site\n\t\t3 button Open search\n";
test("the page's own bar, never the browser's; a button that brings it up; nothing where there is none", () => {
  assert.equal(searchIn(PAGE).field.n, 4);
  assert.deepEqual([searchIn(LATER).field, searchIn(LATER).button.n], [null, 3]);
  assert.deepEqual(searchIn("0 standard window A\n\t1 text field Description: smart search field\n\t2 HTML content A\n\t\t3 text field Description: E-mail\n"), { field: null, button: null });
});
test("types into it and presses Return, in the same tab; false without one", async () => {
  const did = [], x = (trees) => ({ ax: async () => trees.length > 1 ? trees.shift() : trees[0], click: async (_a, n) => did.push(["click", n]), key: async (_a, k) => did.push(["key", k]), type: async (_a, t) => did.push(["type", t]) });
  assert.equal(await searchHere(x([PAGE]), "S", "piano"), true);
  assert.deepEqual(did, [["click", 4], ["key", "cmd+a"], ["type", "piano"], ["key", "Return"]]);
  did.length = 0; assert.equal(await searchHere(x([LATER, LATER, PAGE]), "S", "piano"), true); assert.deepEqual(did[0], ["click", 3]);
  assert.equal(await searchHere(x(["0 standard window A\n"]), "S", "piano"), false);
});

test("the words an address searches for, and only inside the site that is open", async () => {
  assert.equal(searchedFor("https://www.youtube.com/results?search_query=piano+lesson"), "piano lesson");
  assert.equal(searchedFor("https://www.youtube.com/watch?v=abc"), null);
  const did = [], x = (at) => ({ page: async () => ({ url: at }), ax: async () => PAGE, click: async (_a, n) => did.push(n), key: async () => {}, type: async (_a, t) => did.push(t) });
  assert.equal(await searchInside(x("https://www.youtube.com/watch?v=1"), "S", "https://www.youtube.com/results?search_query=piano"), true);
  assert.deepEqual(did, [4, "piano"]);
  assert.equal(await searchInside(x("https://www.google.com/"), "S", "https://www.youtube.com/results?search_query=piano"), false);
});
test("an address that sends or shares words is no search", () => {
  assert.equal(searchedFor("https://x.com/intent/tweet?text=hello+all"), null); assert.equal(searchedFor("https://web.whatsapp.com/send?text=hi"), null); assert.equal(searchedFor("https://x.com/share?q=hi"), null);
  assert.equal(searchedFor("https://www.youtube.com/results?search_query=piano+music"), "piano music");
});

test("a search bar without a name of its own is found by the word beside it (YouTube, Reddit), and a long button too (GitHub)", () => {
  const page = (...l) => ["0 standard window X", "1 html content X", ...l].join("\n");
  assert.equal(searchIn(page("5 combo box", "6 text Value: Search", "7 button Search, Help: Search")).field.n, 5);
  assert.equal(searchIn(page("5 link Home", "6 text entry area", "7 text Value: Search Reddit", "8 link Sign Up")).field.n, 6);
  assert.equal(searchIn(page("5 text entry area", "6 text Value: Write a comment", "7 button Search")).field, null);
  assert.equal(searchIn(page("5 button Open quick search dialog, type / to search")).button.n, 5);
  assert.equal(searchIn(page("5 button Search with your voice")).button, null);
});

test("a search by voice or by picture is never pressed, in no language", () => {
  const page = (name) => `0 standard window X\n1 html content X\n5 button ${name}`;
  for (const n of ["Search by voice", "Utiliser la recherche vocale", "Rechercher par image", "Buscar por voz", "Busca por voz", "Buscar con una imagen", "Suche per Stimme, suchen", "Suchen mit der Sprache", "Cerca con la voce, ricerca vocale", "Cerca per immagini", "Zoeken met je stem", "Zoeken met spraak", "Sök med rösten", "Szukaj głosem", "Search with your microphone", "Search with Google Lens", "Search by camera"]) assert.equal(searchIn(page(n)).button, null, n);
  for (const n of ["Search", "Rechercher", "Buscar", "Suchen", "Cerca", "Zoeken", "Open search", "Find a store"]) assert.equal(searchIn(page(n)).button?.n, 5, n);
});
test("Google's page in French: its own field, not the voice search and not Safari's search menu", async () => {
  const tree = (field) => ["0 standard window tunnel - Recherche Google", "\t5 scroll area", "\t\t6 html content Description: tunnel - Recherche Google", ...(field ? ["\t\t\t18 combo box Rech., Value: tunnel"] : []), "\t\t\t24 button Utiliser la recherche vocale", "\t\t\t25 button Rechercher par image", "\t385 button Show Search Menu, ID: UnifiedField._magnifyingGlassButton", "\t386 text field Description: smart search field, ID: WEB_BROWSER_ADDRESS_AND_SEARCH_FIELD"].join("\n");
  assert.equal(searchIn(tree(true)).field.n, 18); assert.equal(searchIn(tree(true)).button, null);
  assert.deepEqual(searchIn(tree(false)), { field: null, button: null });
  const did = [], x = { page: async () => ({ url: "https://www.google.com/search?q=a" }), ax: async () => tree(false), click: async (_a, n) => did.push(n), key: async () => {}, type: async () => {} };
  assert.equal(await searchInside(x, "Safari", "https://www.google.com/search?q=b"), false); assert.deepEqual(did, []);
});
