<div align="center">

<img src="docs/img/icon.png" width="128" height="128" alt="Jarvis app icon: a wavy ring with a curved arrow">

# Jarvis

<p><b>Say what you want. Your Mac does it, on the screen, while you watch.</b></p>

<p>
  <a href="https://github.com/Solomon-69/Jarvis/releases/latest"><img alt="Version" src="https://img.shields.io/badge/version-1.0.1186-2f4fd8?style=flat-square"></a>
  <img alt="macOS 14 or later" src="https://img.shields.io/badge/macOS-14%2B-1f1d1a?style=flat-square&logo=apple&logoColor=white">
  <img alt="Apple silicon" src="https://img.shields.io/badge/Apple_silicon-M1_or_later-1f1d1a?style=flat-square">
</p>

<p>
  <a href="https://github.com/Solomon-69/Jarvis/releases/latest/download/Jarvis.zip"><img alt="Download for Mac" height="40" src="https://img.shields.io/badge/Download_for_Mac-1f1d1a?style=for-the-badge&logo=apple&logoColor=white"></a>
</p>

<img src="docs/img/poster.png" width="880" alt="A poster of Mount Fuji with a red gate, a lake and a cherry tree in Excalidraw, drawn by Jarvis; the orb sits at the top of the screen">

<sub>Drawn by Jarvis with the mouse, in Safari, from two spoken sentences.</sub>

</div>

## Contents

- [What it does](#what-it-does)
- [Install](#install)
- [How to use it](#how-to-use-it)
- [Settings](#settings)
- [Permissions](#permissions)
- [Privacy](#privacy)
- [Requirements](#requirements)
- [Questions](#questions)
- [Build it yourself](#build-it-yourself)
- [Credits](#credits)
- [Licence](#licence)

## What it does

### It works in your own apps

Jarvis moves a blue pointer, clicks and types in the apps you have: Safari, Mail, Notes, Numbers, Finder, PowerPoint and more. You see every step. Touch the mouse or the keyboard and it stops; let go and it carries on.

<img src="docs/img/table.png" width="880" alt="A travel plan as a table in TextEdit, with prices in yen and euros">

<sub>Prices and hours looked up in Safari, then written as a real table in TextEdit.</sub>

### It listens while it works

Ask something in the middle of a task and you get your answer while the work goes on. Say "no wait, on Tuesday" and it changes what it is doing. Words that are not meant for it are left alone, and it follows the voice of the person who called it. When a sentence arrives garbled, it asks you to say it again.

### It takes on long jobs

A form with sixty entries, a folder full of receipts, a page of drawing: Jarvis plans the row of steps, does them quickly and checks the result before it says that it is done. When something was not possible, it says so.

### It knows your files, your calendar and your tables

Ask what stands in a PDF, even a scanned one, have pages taken out, put in order or joined, turn pictures the right way up and name them after what they show. Repeating calendar entries can be moved or left out for one single day. Tables in Numbers and on a TextEdit page are read, changed and sorted as real tables.

### It makes presentations

Say what the talk is about. You get slides with a look that suits the subject, real photos with the names of the photographers, and one idea on each slide, for Google Slides, PowerPoint or Keynote.

<img src="docs/img/slides.jpg" width="880" alt="Slides about lighthouses in PowerPoint, made by Jarvis, with the photographer named under the photo">

### It signs in the way you do

Show Jarvis once how you sign in to a site, for example with Google or with your saved passwords. Next time it takes the same way. It never sees, stores, types or says a password or a code.

### It keeps your windows tidy

Windows go from the top of the Dock to the menu bar, one, two or three beside each other, and follow when the Dock hides or comes back.

## Install

1. [Download Jarvis](https://github.com/Solomon-69/Jarvis/releases/latest/download/Jarvis.zip) and open the file.
2. Move Jarvis into your Applications folder and open it.
3. The welcome screens show you the switches that macOS wants you to turn on. Only you can do that.

Each version is checked by Apple. Your settings stay when you put a new version over the old one.

## How to use it

| To | Do this |
|---|---|
| Talk to it | Say "Jarvis" or "Hey Jarvis", click the orb at the top in the middle, or tap Left Control |
| Type to it | Press Ctrl + Space |
| Pause it | Touch the mouse, the trackpad or the keyboard |
| Stop it | Say "stop", or press Ctrl + Option + Esc |
| Open its menu | Click the orb, or its icon in the menu bar |
| Open its settings | Click its icon in the Dock |

A few things to try:

- "Put Safari on the left and Notes on the right."
- "Find the receipts from November and add them up in a table."
- "Make eight slides about lighthouses for my class, in Google Slides."
- "From now on, always use the metric system."

More in the [guide](docs/product/jarvis-guide.md).

## Settings

| Page | What you set there |
|---|---|
| General | How Jarvis looks on your Mac, the orb, the Dock icon |
| Shortcuts | The keys to talk, type and stop |
| Voice | The language it listens for, its voice and how loud it is |
| Skills | What it can do in single apps |
| Model | Which brain plans the work |
| Browsers | Which browsers it may work in |
| Permissions | What macOS allows, and what is missing |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/settings-dark.png">
  <img src="docs/img/settings-light.png" width="720" alt="The settings window of Jarvis">
</picture>

## Permissions

| Switch | What for |
|---|---|
| Accessibility | To read what is on the screen, click and type |
| Screen Recording | To see the window it works in |
| Microphone, Speech Recognition | To hear you |

Jarvis never clicks or types in password managers or terminals. The fixed rules are in [docs/rules.md](docs/rules.md).

## Privacy

- What you say is turned into words on your Mac.
- For work that needs thinking, the words and what the window shows go to the brain you chose, for example Claude with your own sign-in. A brain that runs on the Mac sends nothing.
- There is no Jarvis account, no advertising and nothing to buy.
- What Jarvis remembers for you is kept in files on your Mac.

## Requirements

- A Mac with Apple silicon and macOS 14 or later.
- For work that needs thinking: your own Claude Code sign-in (or Codex or Antigravity), or a model on the Mac. Simple things, such as opening an app, need none.

## Questions

<details>
<summary>The permission is switched on, but Jarvis says it is missing.</summary>

Switch it off and on again in System Settings, Privacy & Security, then open Jarvis again.
</details>

<details>
<summary>It does not react to its name.</summary>

Look whether the microphone is allowed under Settings, Permissions. In a loud room, click the orb and speak then.
</details>

<details>
<summary>It stopped in the middle.</summary>

It pauses when you touch the mouse or the keyboard. Let go for a moment, or say "go on".
</details>

<details>
<summary>How do I get a new version?</summary>

Download it here again and put it over the old one. The number is in the menu and at the top of this page.
</details>

<details>
<summary>How do I remove it?</summary>

Quit Jarvis and drag it to the Trash. To remove your settings as well, follow [docs/uninstall.md](docs/uninstall.md).
</details>

## Build it yourself

You need the Xcode Command Line Tools and Node.js 20 or later.

```sh
npm ci --ignore-scripts
npm test
app/build.sh --install --open
```

With a "Developer ID Application" certificate the app is signed with it. Without one, macOS asks for the permissions again after each build.

## Credits

Jarvis is based on [OpenSkydive](https://github.com/Mars-CRM-Agent/OpenSkydive) by the OpenSkydive contributors, used under the [MIT License](LICENSE). [NOTICE.md](NOTICE.md) lists the other projects it builds on. Jarvis is not affiliated with OpenAI or with the original project.

## Licence

[MIT](LICENSE). The licence and the credits of the original project stay with every copy.
