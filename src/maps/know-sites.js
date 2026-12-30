// How work is done on a few websites that draw their own surface, so that their page says little about it. General facts and the sites'
// own keys (their help pages, 26 Dec 2026): no finished task, no answers, nothing about a person. Used like know.js.
const GEOGUESSR = {
  of: /(?:^|\.)geoguessr\.com$/,
  always: "Every game is played the same way, whatever the words. {geo: {play: \"A Community World\"}} opens that map by its address in the one tab, presses Play and brings the first round (that map when none is named; any other by its name); when GeoGuessr is opening already, begin with {geo: \"look\"}. geo is the step for a round: "
    + "{geo: \"look\"} brings the full circle in three pictures, and three more from further along the road; {geo: {read: [2, 640, 300]}} the same place closer: picture 2 at x 640, y 300 (they are 1200 wide), for a sign; {geo: {go: \"ahead\", times: 6}} drives along the road and looks around again (or \"back\"); "
    + "{geo: {pin: [-34.21, 116.14], within: 60}} (within: how many km you may honestly be off) puts the pin at latitude, longitude, guesses, tells the points, opens the next round and brings its pictures (if you are unsure it first shows you more): then answer with the next geo at once. "
    + "With every read and go also give the best guess so far, best: [lat, lon]: after 60 seconds it is given for you, and a round is never lost. With every geo step also because: \"...\", one sentence: what you saw, what you take it to mean, and the other place it could be (it is kept, and answers \"why did you guess there?\"). When they say \"guess\" or \"hurry\": {geo: \"guess\"} gives it at once. When a sign names the very place, the exact spot is worth it: {geo: {map: [lat, lon], zoom: 13}} shows the game's map there, {geo: {map: {at: [x, y]}, by: 3}} goes closer, {geo: {pin: {at: [x, y]}}} pins at that point of the picture. When they want 5,000, the first geo step tells you how: follow it. If a pin fails, do the same pin once more. Never scroll, drag or click the map yourself. "
    + "Play from the pictures alone: no search, no Maps, no other page, nothing the page says in words about the place. Only single player and private games with friends; never ranked games.",
  lines: [
    ["play game round guess points find spot location look around move clues country region", "work out the place like an expert, in this order: which side of the road, script and language, plates, road lines, poles, bollards, signs, soil, plants, sun (north or south), camera car and its generation; then the region within the country; then the most likely town or road. Give the pin real coordinates with two or three decimals, in the middle of what is likely, on land. A name on a sign or shop, a road number or a phone code is worth a read: they settle the town"],
    ["points perfect every each round 5000 25000 full 24000 best level", "each round has 50 seconds and a pin takes 10 of them, so look before you pin: 4,900 points are 30 km, and a wrong country costs thousands. Unless a sign already names the town, always look two to four times more: read what may be a sign, a plate, a shop or a pole close up, and drive {go: \"ahead\", times: 10} (the other way with \"back\") towards houses, a junction or a sign. Before a pin name to yourself the two likeliest countries or regions and what speaks against each; while two far apart are left, look once more. Then the likeliest town or road there, with three decimals; in a named town its very street"],
    ["duel duels party friend friends against private battle team versus", "against others speed counts: use {geo: {look: true, quick: true}} and {geo: {pin: [lat, lon], quick: true}}: three pictures only, no driving. When somebody else has guessed, the edge turns red and 15 seconds are left: pin your best guess at once"],
  ],
};
const ONSHAPE = {
  of: /(?:^|\.)onshape\.com$/,
  always: "Documents page: Create > Document. In a part studio: the feature list is on the left, the tools at the top, the model in the middle, tabs at the bottom (+ adds an assembly). Tools are quickest through the search of tools (alt+c, type its name, return). "
    + "A dialog of a feature takes numbers in its fields, tab goes to the next one, return is the green tick. Sizes are in the document's units: write 40 mm.",
  lines: [
    ["sketch draw circle rectangle line shape part model profile", "sketch: shift+s, click a plane in the feature list (Top, Front, Right) or a flat face, then n looks straight at it. l line, g corner rectangle, r centre rectangle, c circle, a arc, shift+f in a sketch rounds a corner; escape ends a tool"],
    ["size exact dimension millimetres mm wide long across diameter radius", "exact sizes: right after drawing type the number and return for each size; or d, click the edge or the circle (two edges for a distance), click beside it, type the number, return"],
    ["extrude pull height thick high body boss base", "give it height: shift+e, the region is taken from the sketch, type the depth in its field; New, Add, Remove and Intersect are at the top of the dialog, Remove with Through all cuts a hole"],
    ["hole holes drill cut remove", "holes: a sketch on the face with circles, then shift+e, Remove, Through all; or the tool Hole with points of a sketch"],
    ["pattern circle evenly spaced copies row holes repeat", "the same thing several times: tool Circular pattern (or Linear pattern), type Feature pattern, choose the feature in the list, the axis is a round face or an edge, then the number of copies"],
    ["round rounded edge edges fillet chamfer bevel corner", "round edges: shift+f, click the edges, type the radius; Chamfer the same way"],
    ["hollow shell wall walls thick inside open", "hollow: tool Shell, click the face that is to be open, type the thickness"],
    ["change edit higher longer more fewer instead", "change something: double-click the feature or the sketch in the list on the left, change the number, return. Everything after it follows"],
    ["assembly together parts lid top mate join second part", "assembly: + at the bottom left > Create assembly, i inserts parts (click them, then the tick), m is Fastened mate: click the middle of a round edge on each part, return"],
    ["check finish result measure look", "look at it: shift+7 is the view from a corner, f fits it into the page, click two things and read the sizes at the bottom right"],
  ],
};
const EXCALIDRAW = {
  of: /(?:^|\.)excalidraw\.com$/,
  always: "An empty canvas with the tools at the top; what is selected gets its colours in the panel on the left. Only a picture shows what is drawn: observe with picture.",
  lines: [
    ["draw rectangle circle ellipse line arrow shape box plan diagram", "a key picks the tool for one shape, then drag: r rectangle, o ellipse, d diamond, a arrow, l line, p pen, t text (click, type, escape). q keeps a tool"],
    ["text label write name words inside", "words in a shape: select it, return, type, escape"],
    ["colour fill red blue green background change", "colour: v, click the shape, then Background or Stroke in the panel on the left"],
    ["move swap copy delete group align", "v selects; drag moves, alt+drag copies, delete removes, cmd+g groups, cmd+z undoes"],
  ],
};
const KRILLION = {
  of: /(?:^|\.)krillion\.io$/,
  always: "Seven questions a day, 25 seconds each; the rarest right answer (One in a Krillion) is worth 100. BEFORE you press play, do the step {krillion: \"answers\"}: it brings today's rarest answer for each question, fetched out of sight and compared between pages ({krillion: {date: \"2026-12-28\"}} for another day). When it says that they are not out yet, do not press play: today's dive counts once. The archive on the site costs money: never buy it. "
    + "After today's dive, or when it is already played or its answers are not out yet, and the user wants to play (more), go to krillion.io/unlimited/classic: Endless Dives, free until the site asks for money; for those give the rarest right answers you surely know. When it asks to pay or to sign in, stop and say so; never clear the site's data for more free games. Tell the score of every game. "
    + "Then play: read the question on the page, type its answer, Return, and the next one at once. Accept the page's own spelling when it offers one. Never sign in or make an account.",
  lines: [["play game question answer rare score wrong refused", "if an answer is refused, type it again in the spelling the page suggests, without accents or with the full name; no list for that question: the rarest right thing you surely know. At the end tell the score"]],
};
const ALL = [GEOGUESSR, KRILLION, ONSHAPE, EXCALIDRAW];
/** The same by the names people say: a site without a map of its own was not known in "open krillion.io" (29 Dec 2026: played without its answers, 495 of 700). */
export const NAMED = { "krillion.io": ["krillion.io", "krillion"], "excalidraw.com": ["excalidraw.com", "excalidraw"], "cad.onshape.com": ["onshape.com", "onshape"] };
/** What is known about working on this site, or null. */
export const knowOfSite = (host) => ALL.find((k) => k.of.test(String(host))) ?? null;
