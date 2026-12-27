// How work is done on a few websites that draw their own surface, so that their page says little about it. General facts and the sites'
// own keys (their help pages, 26 Dec 2026): no finished task, no answers, nothing about a person. Used like know.js.
const GEOGUESSR = {
  of: /(?:^|\.)geoguessr\.com$/,
  always: "Home page: Maps in the menu at the top; there A Community World and other maps; a map's page has Play, then Single player and Start. In a round the street picture fills the page, the small map is at the bottom right: it grows when the pointer is on it. "
    + "Only a picture shows what is there: observe with picture. Five rounds, 5,000 points each for a guess within about 150 metres, so 25,000 needs the exact spot every time. The pin belongs where the round BEGAN: before every guess press r, look at that place once more and put the pin exactly there; 4,999 means some metres too far. No sign to be found: drive the other way or turn off at a junction, then find the spot by the shapes (bend, junction, river, railway, coast) on the map; never leave a round without a guess. When the full score asked for can no longer be reached, do not finish and do not report: leave the game and start a new one at once, on the same map, until it is reached or the user says stop.",
  lines: [
    ["play game round guess points find spot location look around move", "look first: drag the street picture sideways by about a quarter of the page four times, one picture each, for a full circle; then go along the road with arrow up or by clicking far ahead on the road (several clicks in one act), towards signs, junctions, shops and town names; scroll in to read a sign, scroll out again"],
    ["play game round guess points find spot location clues country region", "read every sign: language, road number, town and distance, phone code, web address, side of the road, plates, poles, bollards. A road number with two place names, or a street with a town, fixes the spot"],
    ["play game round guess points map exact zoom compare", "then the map: put the pointer on the small map, make it larger with its arrow button and keep it open with the pin button beside the arrows, else it shrinks and the next click lands on Guess. Zoom by scrolling or with +, never by a double click (that sets a pin); drag to move. Scroll in on the town, follow the road number, and compare the bend, the junction and the names with the picture. Keep zooming until single streets are named, click the exact place, take a picture: is the pin at the very bend or house where the round began? Only then press Guess, in a step of its own, never in one row with clicks on the map"],
    ["play game round guess points start back return", "r goes back to the start of the round (the guess is for that place, not for where you have moved to), z one move back, c sets a mark to come back to, space presses Guess and then goes on to the next round"],
    ["points perfect every each round 5000 25000 full", "take as many moves as the exact spot needs, there is no hurry unless a clock runs. After a guess look at how far off it was and why. A finished game below what was asked for: start a new one at once, on the same map"],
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
const ALL = [GEOGUESSR, ONSHAPE, EXCALIDRAW];
/** What is known about working on this site, or null. */
export const knowOfSite = (host) => ALL.find((k) => k.of.test(String(host))) ?? null;
