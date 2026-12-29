// What a request brings along for an app it works in: its commands in another language, and how the app is worked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { appText } from "../src/maps/index.js";
import { frenchMenus, frenchWords } from "../src/maps/french.js";
import { bestKnow, knowOf } from "../src/maps/know.js";
import { wanted } from "../src/maps/words.js";

const PREMIERE = "com.adobe.PremierePro.27";
const menus = [["Premiere > Quitter Premiere", "cmd+q"], ["Fichier > Nouveau > Calque d’effets..."], ["Fichier > Exportation > Média...", "cmd+m"], ["Séquence > Ajouter des pistes..."], ["Elément > Imbriquer..."]];
const app = (words) => appText({ id: "x.y", name: "Adobe Premiere Pro 2027", menus }, wanted(words, { translate: frenchMenus(menus) !== frenchWords(words) }));

test("an English request finds the command in French menus", () => {
  assert.match(app("add an adjustment layer in Premiere"), /fit: [^;]*Calque d’effets/);
  assert.match(app("export the film"), /Exportation > Média\.\.\. \(cmd\+m\)/);
  assert.match(app("nest these clips"), /Imbriquer/);
});
test("the app's own name does not bring its Quit command along", () => assert.doesNotMatch(app("in Premiere export the film"), /Quitter/));
test("a French request in a French app needs no translation", () => {
  assert.equal(frenchWords("ajoute un calque dans la séquence"), true);
  assert.equal(frenchWords("add a layer to the sequence"), false);
  assert.equal(frenchMenus([["File > New", "cmd+n"]]), false);
});
test("how Premiere is worked: only the lines the request is about, whatever its version", () => {
  const { lines } = knowOf(PREMIERE), about = (w) => bestKnow(wanted(w), lines).map((l) => l[1].split(":")[0]);
  assert.ok(knowOf("com.adobe.PremierePro.31"));
  assert.equal(knowOf("com.apple.TextEdit"), null);
  assert.equal(about("mask the person so the text is behind them")[0], "mask");
  assert.ok(about("put a title on the video that slides in").includes("title"));
  assert.equal(about("export it as an mp4")[0], "export");
  assert.ok(about("open it").length <= 1);
});

test("Notes: what is bought is ticked, never deleted", () => { assert.match(knowOf("com.apple.Notes").always, /cmd\+shift\+u/); assert.equal(knowOf("com.apple.NotesX"), null); });

test("a site that has a note but no map is known by its name", async () => {
  const { mapsFor } = await import("../src/maps/index.js");
  for (const s of ["Open krillion.io in Safari and play today's game.", "play Krillion"]) assert.match(mapsFor(s).text, /\{krillion: "answers"\}/, s);
});

test("Safari's small sound menu is told only when sound is meant", async () => {
  const { mapsFor } = await import("../src/maps/index.js"), at = (w) => mapsFor(w, { app: "com.apple.Safari" }).text;
  assert.match(at("open a game in Safari with the sound off"), /press escape/); assert.doesNotMatch(at("open the news in Safari"), /press escape|undefined/);
});
