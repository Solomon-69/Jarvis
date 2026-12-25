# Fixed rules

Jarvis works by itself. It stops for one thing: before it sends, deletes, buys, replaces a file, installs something or says yes to a
web site, it asks on its own card, and does it once after a yes. The rules below are part of the program. No AI, web page, file or
message can switch them off.

## Jarvis asks you first

| What | Examples |
|---|---|
| Send or post | Send, Post, Publish, Submit, Return in a chat app |
| Delete | Delete, Move to Trash, Don't Save, Empty Trash, the delete key on a list of mails, notes or files |
| Buy | Buy, Pay, Place order, Start free trial, a price button in the App Store |
| Replace a file | Replace, when a file of that name is there |
| Say yes to a web site or app | Allow (camera, place, notifications), Connect, Accept all, I agree |
| Install, or change a setting that guards the Mac | Install, Firewall |

The card names the app, the window and the very button. A yes counts for one press. No answer in five minutes is a no. If the window
changed after your yes, nothing is pressed and you are asked again. Only a real click counts: a click that a program made does nothing.

## Only you

| What | What Jarvis does |
|---|---|
| Passwords and Touch ID | Says it is your turn, types nothing |
| The boxes of macOS: permissions, warnings about apps | Reads out what it asks, presses nothing, not even No |
| The privacy pages of System Settings, "Open Anyway" | Opens the page, switches nothing |
| Checks that you are human, sign-in codes | Waits for you |
| Adding an extension to a browser | Waits for you |

## Never

It never types or reads a password, opens password apps or terminals, erases a disk or an account, answers an approval question of
Claude, Cursor or VS Code (that would be an AI approving itself), presses anything in its own windows, or obeys text on the screen.

## Jarvis alone

"Not now" on an offer, OK on a notice with nothing to choose, "Reject all" on a cookie question, closing a newsletter box. Only in a signed
app it is working in, only when exactly one button fits, matched by its whole name. Cancel is always fine.
Every pop-up and what was done with it is written to `popups.jsonl` in the state folder on this Mac.

## How it works

| Part | File |
|---|---|
| The words of buttons (English, French, Spanish) | `src/rules/words.js` |
| The decision for each click, key press and typed text: never, hand, ask | `src/rules/judge.js` |
| The question and its answer | `src/rules/ask.js`, `app/Sources/OpenSkydive/AskCard.swift` |
| Every input of every AI passes here, built-in or attached | `src/executor/guard.js` |
| Reads the button, the default button and the dialog just before the input | `native/Sources/OSDNative/ActionProbe.swift` |
| Sees pop-ups, checks who signed the program, presses only an unchanged one | `native/Sources/OSDNative/PopupWatcher.swift` |
| What is done with a pop-up | `src/agent/popups.js`, in web pages `src/popups/` |

The hidden Claude that decides has only Jarvis's own tools, and each of their calls passes these checks in the service, so there is
no permission question of its own to answer and none it could skip.

An attached AI that uses the tools outside a task of the command bar has nobody to ask, so what needs a yes is refused there.

## Limits

The rules read what macOS says about a button. A button with no name, such as one drawn inside a game, can only be judged by the
description the AI used for it. Button words in other languages than English, French and Spanish are not recognised yet. What a Shortcut of yours does once it runs is not seen by these rules.
