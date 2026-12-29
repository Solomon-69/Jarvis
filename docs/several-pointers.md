# What runs at the same time, and what takes turns

Read from the code on 29 December 2026 (`src/lanes.js`, `src/lane-of.js`, `src/desk.js`, `native/Sources/OSDNative/InputGate.swift`).

1. Two different apps: at the same time. Every app has its own lane, and clicks, keys and text go to the app itself, not to the one mouse of the Mac.
2. One app, only pointer steps by position (click, drag, scroll) or Excel content steps: at the same time, whole gesture by whole gesture.
3. One app, typing, keys or clicks on numbered elements: one after the other, because an app has one place where text goes and the numbers change.
4. Drawing: alone on the whole Mac. It uses the real mouse in the front window, so several pointers cannot make one painting faster.
5. Bringing an app or a web page to the front, and WeChat: alone, because there is one front.
6. Typing in some Electron editors: alone for a moment, because they only take text while they are in front.
7. Pages that are only read (`look_up`): up to 8 at the same time in the background. Nothing is pointed at, so no pointer shows.
8. The AI thinks once for all parts: it hands them over in one call (`act_together`, 2 to 5 parts). Two requests of the user still run one after the other.
9. Each part has its own pointer in its own colour (`SecondPointers.swift`); the first pointer keeps Jarvis's own. Parts in the same app and lane show theirs one after the other.
10. Not measured yet on real apps: how much faster several are than one. Until then nothing asks the AI to split a task that one call does as well.
