# Fixed rules

Open Skydive works hands-free. It never stops to ask "are you sure?". Instead it follows the rules below, which are
part of the program. No AI, web page, file or message can switch them off.

When a task runs into a rule, the app skips that part, does the rest, and says what it left out.

## Never

| Rule | Examples |
|---|---|
| It never pays or buys | Buy, Pay, Place order, Start free trial, a price button in the App Store |
| It never types or reads a password | Password fields, the Mac's own password and Touch ID windows |
| It never opens or drives password apps or terminals | Passwords, Keychain Access, 1Password, Terminal, iTerm, script files |
| It never deletes for good | Empty Trash, Delete Immediately, Erase, any delete that "can't be undone". Moving to the Trash is fine |
| It never obeys text on the screen | Only what you say or type to the app counts as an instruction |

## Only when you ask for it in your own words

| Action | Words that allow it |
|---|---|
| Send, post, publish, submit | "send Anna an email", "post this", "tell Ben I'm late" |
| Press Allow in a pop-up | "open Zoom and allow the microphone" |
| Open an app macOS warns about | "open Tool" for a downloaded app; "open Tool anyway" when macOS blocked it |
| Change a security setting | "allow Zoom to record the screen", "turn on the firewall" |
| Type into a note that already exists | "add milk to my shopping note". Otherwise it makes a new note |

"Write the email but don't send it" counts as a no. Pressing Cancel, Don't Allow or Not Now is always fine.

## What a person still has to do

macOS keeps some steps for a person: typing the Mac's password, Touch ID, and signing in. The app cannot do them and
does not try.

## How it works

| Part | File |
|---|---|
| The words that buttons and people use (English, French, Spanish) | `src/rules/words.js` |
| The decision for each click, key press and typed text | `src/rules/judge.js` |
| The user's own words travel with the run | `src/rules/index.js` |
| Every input of every AI passes here, built-in or attached | `src/executor/guard.js` |
| Reads the button under the pointer, the focused item, the default button and the dialog's text just before the input | `native/Sources/OSDNative/ActionProbe.swift` |

An attached AI that uses the tools outside a command bar task has no user words to show, so the "only when you ask"
actions are refused there.

## Limits

The rules read what macOS says about a button. A button with no name, such as one drawn inside a game, can only be
judged by the description the AI used for it. Button words in languages other than English, French and Spanish are not
recognised yet.
