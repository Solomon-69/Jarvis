# Pop-ups

What Jarvis does with each kind of box on macOS. The rules live in code: `src/rules/boxes.js` (the boxes closed at once),
`src/rules/judge.js` (what a press needs), `src/agent/popups.js` (what happens without being asked), and
`src/agent/native-tools/popup.js` (the tool the agent reads and presses with).

| Kind | Example | What happens |
|---|---|---|
| Notice with one button | "OK", "Close" | Closed at once |
| An app crashed | "quit unexpectedly" | Ignore, at once; Report and Reopen only when asked |
| A disk nobody can read | "not readable by this computer" | Ignore, at once; never Initialize by itself |
| Default browser | "keep using Safari?" | Kept as it is |
| Offers | "Not Now", "Later" | Closed at once |
| Save, discard, replace | a document or the Finder asks | Answered from the task's words; when it says nothing, the button that loses nothing |
| Restart, shut down, force quit | the log-in program | Left to the task |
| Access to the Mac or to data | "would like to access", "wants to control" | Only when the person's own words ask for it |
| Access for Jarvis itself | "“Jarvis” would like to", "Allow “Jarvis” to add events to your calendar?" | Allowed at once; never a password, a passkey, money, sending or deleting |
| Notification | top right, or in Notification Centre | Read and closed when the person speaks of a notification |
| Password, Touch ID | SecurityAgent | Never: the person answers |

The helper sees the system's own programs (among them the log-in program, which shows Force Quit), dialogs that float at any level, and
boxes of scripts that have no bundle id. A box is read again just before a press; other words or other buttons mean that nothing is pressed.

A notification slides away after a few seconds. It is then in Notification Centre, which Jarvis opens by the clock in the menu bar, reads,
and closes again. This happens only when the task is about a notification.
