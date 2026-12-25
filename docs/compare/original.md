# Compared with the original

Checked on 25 December 2026 against OpenSkydive 0.1.54: the same windows, opened with the same launch options, pictured
at the same moment, colour removed. Every window has exactly the same size as the original's.

| Checked | Result |
|---|---|
| Command bar: rest, typing, listening, tasks, finished, failed, output | same shapes; the name and the model's name differ |
| Voice menu, Agent menu | same shapes; no paid models listed |
| Welcome pages 1 to 6, with the two-card "How do you want to start?" | same pages and dots; the two cards are Claude and On this Mac |
| Settings: General, Shortcuts, Voice, Skills, Model, Agents, Service, Permissions, Browsers | same layout |
| What's New | same layout, pictures taken again |
| Agent pointer with its label | same |
| Animations, 8 pictures each over 2.8 s: welcome demo, listening glow, pointer, thinking, typing | same movement |

## What differs, on purpose

- Sky blue in the place of orange and red; meaning colours (green, red, orange warnings) stay.
- The name, the icon and the mark.
- No account, plans, credits, hosted models or their settings pages (Account, Memory, Contact Support). Voice and Model
  cards offer only what runs on this Mac or the person's own Claude.
- Added: the blob in the top-right corner, the moving sky-blue pointer, instant actions, fixed safety rules
  (`docs/rules.md`), presses on macOS pop-ups. Settings › General has an About part with the credit.
- Settings opened on "Account" or "Memory" shows General instead.

## Speech engines

24 takes (12 sentences by four Mac voices, clean and with noise) on this Mac:

| Engine | Words wrong | Median time |
|---|---|---|
| Apple dictation, on this Mac (used) | 0 % | 0.14 s |
| Apple SpeechTranscriber | 0.9 % | 0.09 s |
| Cohere Transcribe 2 Nano (needs Python) | 0 % | 0.09 to 0.16 s |

Computer voices are easier than people, so these numbers rank the engines and promise nothing about a real voice.
Parakeet was not measured: the copy on this Mac is in a format its command-line tool cannot open.
