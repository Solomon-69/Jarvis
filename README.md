<div align="center">

<img src="docs/img/icon.png" width="136" height="136" alt="Jarvis app icon: a white arrow on deep blue">

# Jarvis

**Say what you want. Your Mac does it, on the screen, while you watch.**

<a href="https://github.com/Solomon-69/Jarvis/releases/latest/download/Jarvis.zip"><img src="docs/img/download.svg" height="48" alt="Download for Mac"></a>

<p>
  <a href="https://github.com/Solomon-69/Jarvis/releases/latest"><img alt="Version" src="https://img.shields.io/badge/version-1.0.1186-2f4fd8?style=flat-square"></a>
  <img alt="macOS 14 or later" src="https://img.shields.io/badge/macOS-14%2B-2f4fd8?style=flat-square&logo=apple&logoColor=white">
  <img alt="Apple silicon" src="https://img.shields.io/badge/Apple_silicon-M1_or_later-2f4fd8?style=flat-square">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-2f4fd8?style=flat-square"></a>
</p>

[Features](#features) · [Install](#install) · [How to use it](#how-to-use-it) · [Privacy](#privacy) · [Questions](#questions)

<br>

<img src="docs/img/demo.webp" width="100%" alt="Jarvis at work: it reads travel pages in Safari, finds a train in Maps, puts three windows side by side, makes a poster and writes a tune">

<sub>One real session, sped up: looking things up, a route in Maps, three windows in place, a poster and a tune. The blue orb and the blue pointer are Jarvis.</sub>

</div>

<br>

## Features

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/img/windows.webp" alt="Safari on the left, Maps at the top right and a TextEdit table at the bottom right">
<h3>Works in your own apps</h3>
Safari, Mail, Notes, Numbers, Finder, Maps and more. Jarvis moves a pointer, clicks and types, and you see every step. "Safari on the left, Maps top right, the document below" is one sentence.
</td>
<td width="50%" valign="top">
<img src="docs/img/table.webp" alt="A three-day plan for Japan as a table in TextEdit, with opening hours and prices in yen and euros">
<h3>Looks things up and writes them down</h3>
Prices, opening hours and the exchange rate from the web, then a real table with the sums done and what is left of your money.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/img/poster.webp" alt="A poster of Mount Fuji with a red gate, a lake and a cherry tree in Excalidraw">
<h3>Makes things</h3>
A poster in Excalidraw, slides with real photos for Google Slides, PowerPoint or Keynote, forms with sixty entries. It checks the result before it says that it is done.
</td>
<td width="50%" valign="top">
<img src="docs/img/tune.webp" alt="A tune in Song Maker, written by Jarvis">
<h3>Finds its way on new pages</h3>
It reads what is on the screen, so it also works where there is no connection to set up, such as this music page. When something was not possible, it says so.
</td>
</tr>
</table>

**It listens while it works.** Ask something in the middle of a task and the work goes on. Say "no wait, on Tuesday" and it changes what it is doing. It follows the voice of the person who called it.

**It knows your files and your calendar.** PDFs, also scanned ones, are read, joined and put in order. Pictures are turned the right way up and named after what they show. One day of a repeating appointment can be moved or left out.

**It signs in the way you do.** Show Jarvis once how you sign in to a site. Next time it takes the same way. It never sees, stores, types or says a password or a code.

**You stay in charge.** Touch the mouse or the keyboard and it stops; let go and it carries on.

## Install

1. [Download Jarvis](https://github.com/Solomon-69/Jarvis/releases/latest/download/Jarvis.zip) and open the file.
2. Open Jarvis. It moves into your Applications folder by itself and takes the place of an older version there.
3. The welcome screens show you the switches that macOS wants you to turn on. Only you can do that.

**Updates:** open Settings, General and click **Check for updates**, or choose it in the menu bar menu. Jarvis downloads the new version, checks that it is genuine and opens again. Your settings stay. Each version is checked by Apple.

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
| General | How Jarvis looks on your Mac, the orb, the Dock icon, updates |
| Shortcuts | The keys to talk, type and stop |
| Voice | The language it listens for, its voice and how loud it is |
| Skills | What it can do in single apps |
| Model | Which brain plans the work |
| Browsers | Which browsers it may work in |
| Permissions | What macOS allows, and what is missing |

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/settings-dark.webp">
  <img src="docs/img/settings-light.webp" width="640" alt="The settings window of Jarvis, with the button that checks for updates">
</picture>
</div>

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
- Jarvis asks GitHub for a newer version only when you click the button for it.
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

Settings, General, **Check for updates**. In a version without that button, download Jarvis here again and open it: it takes the place of the old one by itself.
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
