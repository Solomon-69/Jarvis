// How a big app is laid out and how its work is done, for apps whose window says little about it (Premiere draws its own panels).
// General facts about the app and its own standard keys, in any language of its menus: no finished task and nothing about a person.
// `always` goes with every task in the app; of `lines` ([what it is about, how]) only those that fit the words of the request.
import { tokens } from "./words.js";

const PREMIERE = {
  of: /^com\.adobe\.PremierePro/,
  always: "Tabs at the top left: Import, Edit, Export. In Edit: source and Effect Controls above left, the program picture above right, the project's files below left, a narrow strip of tools, and the timeline below right (V1, V2... video tracks from the bottom up, A1, A2... audio; a clip on a higher track covers those below). "
    + "Keys go to the panel that is in use (blue edge), so press its key first: shift+1 project, shift+2 source, shift+3 timeline, shift+4 program picture, shift+5 Effect Controls, shift+7 effects. Home and End go to the start and the end, up and down to the previous and next cut, left and right one frame (with shift five), space plays, cmd+s saves",
  lines: [
    ["playhead time position go to second timecode", "a time: click the blue time code at the top left of the timeline, type it without marks (500 is 5 seconds, 1:12 is second 1 frame 12), return"],
    ["import file media footage video photo picture music add clip", "import: cmd+i, cmd+shift+g for the path, return, return; several files of one folder can be taken together with cmd"],
    ["new sequence portrait landscape size vertical resolution", "sequence from a clip: select it in the project, then the menu command New sequence from clip; the size is in Sequence settings"],
    ["place put timeline track clip insert overwrite add layer", "put a clip on the timeline: select it in the project, set the playhead, then , inserts and . overwrites on the track whose V1 or V2 mark at the far left is on; or drag it to the track and time"],
    ["track video select target copy paste move up layer", "move a selected clip to the track above or below with alt+up and alt+down, by one frame with cmd+left and cmd+right; paste goes to the lowest track that is switched on, at the playhead"],
    ["cut split trim shorten remove part start end", "cut at the playhead: cmd+k (all tracks: cmd+shift+k); q takes away from the previous cut to the playhead, w from the playhead to the next cut, both close the gap; shift+delete removes a clip and closes the gap"],
    ["select clip playhead", "select the clip under the playhead: d; everything on the timeline: shift+3, cmd+a"],
    ["speed slow motion fast duration length still", "speed or length of a clip: select it, cmd+r"],
    ["scale size zoom position move rotate rotation opacity fade motion", "Motion and Opacity of the selected clip are in Effect Controls (shift+5): click the blue number, type, return; tab goes to the next number"],
    ["animate animation keyframe zoom slide move fade grow spin motion", "animate: select the clip, playhead at the start, press the stopwatch left of the value in Effect Controls (this makes the first keyframe) and set the value; move the playhead, set the other value: the next keyframe makes itself. Select keyframes, right-click, Temporal interpolation, Ease in or Ease out makes it smooth"],
    ["mask circle shape hide part reveal object cutout behind person", "mask: select the clip, in Effect Controls press the ellipse, rectangle or pen under Opacity; drag its edge or corners in the program picture; Mask feather softens it, Mask expansion makes it bigger and its stopwatch animates it; Inverted turns it round. The Object mask tool finds a person or thing by itself"],
    ["track matte text video inside letters", "video inside letters: text on the track above the clip, effect Track Matte Key on the clip, Matte set to the track of the text"],
    ["effect blur colour glow filter apply find", "effects: shift+7, type its name in the search box, double-click it: it goes on the selected clips. Its values are in Effect Controls"],
    ["transition dissolve fade between clips", "transition: playhead on the cut, cmd+d gives the standard one (cross dissolve), cmd+shift+d for sound; others are dragged from Effects onto the cut"],
    ["text title words caption graphic font", "title: playhead where it starts, shift+4, cmd+t makes a text layer in the picture, type the words, escape; font, size, colour, shadow and alignment are in Properties, on the right"],
    ["rectangle ellipse shape bar line graphic", "shape: cmd+alt+r a rectangle, cmd+alt+e an ellipse, as a new graphic at the playhead or a layer of the selected one; size and colour in Properties"],
    ["adjustment layer look all clips colour grade grading", "one look for many clips: New adjustment layer, put it on the track above them, stretch it over them, and give it the effects"],
    ["colour grade grading brightness contrast warm cold saturation look", "colours: effect Lumetri Color, its values in Effect Controls or the Color panel"],
    ["nest group clips together one", "several clips as one: select them, menu command Nest"],
    ["marker beat music rhythm", "m sets a marker at the playhead, also while it plays; shift+m goes to the next"],
    ["sound volume louder quieter music mute audio", "volume: select the clip, g, type the decibels, return"],
    ["export render save video mp4 finished film", "export: cmd+m, set the file name, the place, the preset (High Quality 1080p HD or Match source) and format H.264, then Export at the bottom right; it is done when the progress box is gone"],
    ["undo mistake wrong back", "cmd+z undoes one step; check the timeline after every change"],
  ],
};
const MUSIC = {
  of: /^com\.apple\.Music$/,
  always: "An offer such as \"Get 3 months\" with \"Accept Now\" means there is no Apple Music plan: close it with its X, never accept it. Without a plan only Library, playlists of the person's own files and the free live radio play here. "
    + "For any other song, artist or kind of music go on at once in the browser: open https://www.youtube.com/results?search_query=WORDS and start the first long video. Say in the answer that it plays there. Music needs a few seconds after it opens.",
  lines: [],
};
// Tried on version 10.5 (27 Dec 2026): three clips joined, their sound taken off and exported in nine seconds.
const QUICKTIME = {
  of: /^com\.apple\.QuickTimePlayer/,
  always: "Its window is a picture: work with the menu bar. Joining clips opens a bar with the clips at the bottom; while it is open, commands work on the selected clip, and return closes it.",
  lines: [
    ["join combine merge add put clip film movie video together behind after end", "join: open the first file, menu Edit > Add Clip to End... then the step choose with the next file (one act). From then on the clip bar is open, and the command is called Edit > Insert Clip After Selection…, again with choose; return at the end"],
    ["remove delete swap replace exchange clip other order move", "another clip instead: View > Show Clips (cmd+e), left and right choose the clip, delete takes it out, Edit > Insert Clip After Selection… or Before Selection… with choose puts one in; return"],
    ["sound audio mute silent noise wind remove take off out", "sound off for good: View > Show Clips (cmd+e), cmd+a, Edit > Remove Audio, return (outside the clip bar the command is off)"],
    ["export save size small 720p 480p 1080p format", "export: File > Export As > 480p…, 720p…, 1080p… then the step save with name and folder (one act). The size is the most it can have: a wide film in 480p is 640 by 360, which is right. File > Save keeps the size it has"],
    ["trim shorten cut start end length", "trim: cmd+t, or Edit > Split Clip (cmd+y) at the playhead and delete the part; return"],
  ],
};
// Tried on version 4.13 (27 Dec 2026): "tick off the tulips" was heard as "take off" and "tip off", and the tulips were deleted.
const NOTES = {
  of: /^com\.apple\.Notes$/,
  always: "A list with circles is a checklist: what is done or bought is ticked and stays; click its line, then cmd+shift+u (the same again unticks). \"Take off\" or \"tip off the milk, I've got it\" is a heard \"tick off\". Delete a line only when they say delete or remove. To put a note right, change only the words that are wrong (double-click a word, or click its line, cmd+left, cmd+shift+right, and type): typed over its title, the whole note becomes a heading.",
  lines: [
    ["checklist tick boxes circles list turn make into", "lines into a checklist: select them, cmd+shift+l"],
    ["add put another more end item things list", "one more in a checklist: click its last line, cmd+right, return, type it: it gets its own circle"],
    ["ticked checked done bottom down clear away remove delete all", "all ticked ones: Format > More > Move Checked to Bottom, Delete Checked, Uncheck All"],
  ],
};
/** Safari is in most tasks, so nothing of it goes with every one. */
const SAFARI = {
  of: /^com\.apple\.Safari$/,
  lines: [["sound mute unmute silent quiet volume loud off", "silence a page by its own sound button. The speaker in the address bar opens a small menu: choose in it, then press escape; while it stays open Safari answers nothing"]],
};

const CHESS = {
  of: /^com\.apple\.Chess$/,
  always: "To play, take the step {chess: {moves: 5}} (that many moves of the user's side), or {chess: {}} for the whole game: it reads the board, works out each move and plays it with the mouse, in seconds. A new game first when one is wanted: cmd+n, then the button Start. It tells how the game stands and why each move was good.",
};

const ALL = [CHESS, SAFARI, PREMIERE, MUSIC, QUICKTIME, NOTES], MOST = 7;
/** The lines about what the request speaks of: a line counts by its words that were said, the ones few lines have most. */
export function bestKnow(want, lines) {
  const sets = lines.map((l) => new Set(tokens(l[0]))), held = (w) => sets.filter((s) => s.has(w)).length;
  const worth = new Map([...want].map(([w, v]) => [w, v / Math.max(1, held(w))]));
  return lines.map((l, i) => ({ l, i, s: [...sets[i]].reduce((sum, w) => sum + (worth.get(w) ?? 0), 0) })).filter((e) => e.s > 0.15).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, MOST).map((e) => e.l);
}
/** What is known about working in this app, or null. */
export const knowOf = (id) => ALL.find((k) => k.of.test(String(id))) ?? null;
