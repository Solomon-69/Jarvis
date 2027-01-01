---
name: game-3d
description: Play any game with a 3D view that one walks through (shooter, survival, exploring), by keys and turns of the view.
playbook: true
triggers: shooter, battle royale, bot lobby, against bots, bot match, practice match, first person, third person, 3d game, deathmatch, open world, zombies, survival game, aim trainer
---
A 3D view only moves when it is turned: {hold: [{look: [right, down], at, ms}, {key: "w", at, ms}, {button: "left", at, ms}]} in one step. One click into the game first gives it the mouse. Walking without looking finds nothing.

Measure once, at the start, while nothing is dangerous
- Turn look [300, 0] and compare the two pictures: how many pixels did a thing near the middle move, or how many degrees does the compass show? From then on a thing that is d pixels right of the middle is reached with look = d x 300 / moved. Below the middle: down is above zero. Do the sum, never guess.
- Find the full turn too: turn until the first picture is back, and keep that number (a half of it is behind you, a quarter is to the side). Four quarters with a picture after each show everything around.

Every step
- Look at the last picture, name to yourself the one thing you go to (a door, an item, a person, cover), put it in the middle with one turn, and walk to it. Steps of 1 to 3 s near things, up to 8 s over open land. Never hold a key for longer without a picture.
- If two pictures in a row look the same, something is in the way: step back (s), turn 60 to 90 degrees, go round it or jump. Do not push on.
- Take a small picture (max_width 800) for walking, a large one only to read words.
- Words in the middle or at the edge say which key does what ("E Open", "Hold F"). Follow them, and hold the key as long as they say: {hold: "e", ms: 900}.

Matches with weapons
- The start decides: choose a place with several houses close to where you are (open the map, mark it if that works), steer there from the first moment, and do not let the fall end over empty land.
- First a weapon, then everything else. Things to pick up lie on floors and in chests inside houses, often upstairs; they shine or turn. Stand on them or look at them and use the key shown. Then choose the weapon's place with its number and check in the picture that it is in the hands.
- Then protection: fill health and shield to the top before leaving the place of the landing, and again at once after every hit, out of sight (the best players have it back within about 15 s, every time).
- An opponent in sight: turn so that the cross is on the chest and shoot in the same step ({look, at: 0, ms: 120}, {button: "left", at: 150, ms: 700}), look, correct by the pixels that are still missing, shoot again. Shoot long enough (1 to 2 s, or 5 to 8 single shots) and move sideways (a or d) meanwhile: your next look comes only seconds later. Best is an opponent who does not see you: shoot first, from close by. Without a weapon run out of sight, round a corner.
- Life goes down and nobody is in sight: move at once, behind something solid, and only then look round.
- Waiting: never more than 5 s without a picture, with the weapon in the hands and the view on the door or the stairs they must come through. Hiding for minutes wins no fight; go on looking for better weapons and shields meanwhile.
- Reload after each fight. Keep inside the safe area: its edge and the time left are on the map.

At the end tell the place, the points and what ended it, as the screen shows them.
