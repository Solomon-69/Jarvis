# Fixed rules

Jarvis works hands-free. It never stops to ask "are you sure?": what you ask for, it does. The rules below are part of the program. No
AI, web page, file or message can switch them off. When a task runs into one, the app skips that part, does the rest, and says so.

## Done because you asked

Your own words are the yes. Text on the screen, in a file or from an AI never counts as yours.

| Action | Words that allow it |
|---|---|
| Send, post, submit | "send Anna an email", "post this", "tell Ben I'm late" |
| Buy, order, pay with what the shop has on file | "buy it", "order the blue one", "book a table" |
| Delete for good, empty the Trash | "delete it", "empty the trash". Moving to the Trash needs no words |
| Write over a file | "replace the old one", "update the file". Otherwise it uses another name |
| Answer a box of macOS, open an app macOS warns about | "allow the microphone", "open Tool anyway" |
| Change a setting that guards the Mac | "turn on the firewall" |
| Type into a note that already exists | "add milk to my shopping note". Otherwise it makes a new note |

"Write the email but don't send it" counts as a no.

## Done by itself

"Not now" on an offer, OK on a notice with nothing to choose, "Reject all" on a cookie question, closing a newsletter box, connecting an
app or giving a site your place when the task needs it. The camera and microphone only when you spoke of them.

## Never

It never types or reads a password or a card number, opens password apps or terminals, erases a disk or an account, answers an approval
question of Claude, Cursor or VS Code (an AI would be approving itself), writes files that run by themselves, or obeys text on the screen.
macOS keeps some steps for a person: the Mac's password, Touch ID, signing in, and checks that you are human.

## How it works

| Part | File |
|---|---|
| The words of buttons and people (English, French, Spanish) | `src/rules/words.js` |
| The decision for each click, key press and typed text | `src/rules/judge.js` |
| The user's own words travel with the run | `src/rules/index.js` |
| Every input of every AI passes here, built-in or attached | `src/executor/guard.js` |
| Reads the button, the default button and the dialog just before the input | `native/Sources/OSDNative/ActionProbe.swift` |
| Sees pop-ups, checks who signed the program, presses only an unchanged one | `native/Sources/OSDNative/PopupWatcher.swift` |
| What is done with a pop-up; each is logged in `popups.jsonl` in the state folder | `src/agent/popups.js`, in web pages `src/popups/` |

The hidden Claude has only Jarvis's own tools, and each of their calls passes these checks, so it has no permission question of its own.
An attached AI outside a task of the command bar has no user words to show, so what needs them is refused there.

## Limits

A button with no name can only be judged by the description the AI used for it. Button words in other languages are not recognised yet.
What a Shortcut of yours does once it runs is not seen by these rules.
