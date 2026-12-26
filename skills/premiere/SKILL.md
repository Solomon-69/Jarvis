---
name: premiere
description: Edit video in Adobe Premiere Pro with the keyboard and its named boxes. Import, cut on the beat, speed, framing, movement, transitions, effects, colour, sound, export.
playbook: true
triggers: premiere, premiere pro, video edit, edit a video, montage, sequence, timeline, trailer edit, reel, short
---
Premiere answers fastest to keys. Send many in one step: {keys: "shift+3 cmd+shift+a pad:500 d"}. pad:500 types 5 0 0 on the number pad and Enter = go to 5 seconds 00 frames (the last two digits are frames). From 60 seconds on put the minutes first: pad:21615 = 2 min 16 s 15 frames.

Rules that save every edit
- Before any pad: time in the timeline, press cmd+shift+a (deselect). With a clip selected, the time MOVES the clip.
- After typing in a box of the Properties panel, the box stays open and eats the next keys. Leave it with one click in the timeline's time ruler, then go on.
- Keys go to the panel in use. If a time does nothing, press shift+1 and then shift+3: that puts the timeline in use again.
- A letter typed with no box open is a shortcut (a comma lays a clip). If the answer says no box is open, click the number again.
- Never press a panel's tab in the timeline by name: that closes the sequence. Reopen it with a double click on it in the Project panel.
- cmd+s after each finished part. If something went wrong, File > Revert goes back to it.
- The names follow the language of the app. Read them once with observe. French: Fichier, Édition, Séquence, Fenêtre, Échelle (scale), Trajectoire/Position, Effets, Exporter.

Start
- New project: File > New > Project, type the name, tick "skip import mode", Browse for the folder, Create.
- New sequence: File > New > Sequence. In its Settings tab set the width and height (1080 and 1920 for a phone), then OK. Take the frame rate of the film.
- Import: {menu: "File > Import..."} then {choose: "~/file.mp4"}, one file at a time.
- Show the Project panel as a list ("Mode Liste"): each row can be double-clicked at its small icon, which opens the clip in the Source monitor.
- Close other projects first. Layout: Window > Workspaces > Effects, then "reset to saved layout".

Laying shots on the beat (about 2 seconds a shot)
1. Work out the beats in frames first: 60 / tempo x frame rate. Cut on beats and hits, never near them.
2. Lay the music first: open it in the Source monitor, {keys: "shift+3 pad:0 shift+2 pad:4000 i pad:5916 o ."} (from 40:00 to 59:16).
3. Click the A1 box left of the timeline off, so later work leaves the music alone.
4. For each shot open its clip, then mark both sides and overwrite:
   {keys: "shift+3 cmd+shift+a pad:600 i pad:719 o shift+2 pad:1516 i pad:1909 o ."}
   Premiere asks how to fit it. Choose "change clip speed (fit to fill)" and OK. The shot lasts exactly to the beat, faster or slower by itself. Keep the source marks free of the neighbouring scene.

Framing and movement
- Select the shot: {keys: "cmd+shift+a pad:600 d"}. The Properties panel then has named boxes: Position_HotTextX, Position_HotTextY, VScale_HotText, Rotation_HotText, Opacity_HotText. Click the name, cmd+a, type, Return.
- Wide film in a tall frame: scale until no black shows (a 4K film with black bars needs 121, a full 4K picture 90). To put a point that stands at share f of the picture's width in the middle: X = 540 + (0.5 - f) x picture width x scale.
- Movement: at the first frame press the diamond of Position and of Scale, set the values, then go to the next moment and set new ones. Each change makes its own keyframe. Follow the person with X.
- Punch on a hit: scale 130 percent of normal on the first frame, normal 5 frames later. Slow push for calm shots: 112 percent at the end.
- A place in the Properties panel changes with folding and scrolling, and names below the fold report old places. Press the small arrow beside a heading to unfold it, scroll with {scroll: {target: [x, y], direction: "down", pages: 3}}, look, then click the number you see. Read the value back.

Transitions
1. Find it in the search box of the Effects panel and click its row. In that panel's menu choose "set selected as default transition". Its length is in the same menu; about 8 frames suits fast edits. Put the old length back at the end.
2. Go to the cut: {keys: "cmd+shift+a pad:600 shift+t cmd+d"} (shift+t takes the nearest cut, cmd+d applies the default). For a whole selected clip, cmd+d puts it at both ends.
- What suits what: flash or white dip on the drop, whip on a turn, glitch before a change of style, fade to black at the end. Leave most cuts plain. If the new shot is shorter than its place, the old one shows through: lay it again to the exact frame.

Person cut out, or a window in a mask
1. Lift the shot to track 2: select it, opt+up. Targeted tracks (V1, V2 boxes) decide what d selects.
2. Take the object mask tool and click the person in the Program monitor. For a small part, choose Rectangle in the tool's shape menu and drag around it (a lens of a mask, a screen).
3. Properties > Effects: track the mask forward (from the first frame), tick "inverted" to make a hole instead, expansion about -24 to stay inside the edge, then press "assign to opacity".
4. Lay other shots on track 1 underneath, small enough to fit the hole, their middle where the hole is.

Colour
- Named boxes: Contrast_HotText, Saturation_HotText, Temperature, Texture, Exposure_HotText. Strong but clean: contrast 1.1 to 1.2, saturation 1.15, texture 25. More than 1.3 burns out skies and drowns night shots. Black and white: saturation 0.

Speed and slow motion
- Fit to fill sets the speed. For smooth slow motion: Clip > Video options > Time interpolation > Optical flow. Not together with echo effects.

What popular edits do
- A calm start of 4 to 6 seconds, one big hit, then bursts: shots of 4 to 8 frames in a row, broken by one shot of 1 to 1.5 seconds. One colour look for all. One moment nobody expects (the film inside an eye, a cut-out hero before changing pictures).

Export
- cmd+s, wait until it is saved, then cmd+m. Click the file name box, cmd+a, type the name with .mp4, Tab, press Export. opt+2 goes back to editing. Then watch the whole file: hero in view, no black gaps, cuts on the hits.
