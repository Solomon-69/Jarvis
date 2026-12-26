# Jarvis

A free assistant for the Mac. Say or type what you want and it does it on the screen, in your own apps: it moves the
pointer (navy blue while it works), clicks and types. Touch the mouse or keyboard and it pauses until you let go.

## What you need

- A Mac with Apple silicon, macOS 14 or later.
- A brain for tasks that need one: your own Claude Code sign-in (or Codex or Antigravity), or a model that runs on the
  Mac. Simple things such as opening an app need none. There is no Jarvis account and nothing to buy.

## Install

Download `Jarvis.app` from this repository's Releases page, move it to Applications and open it. The welcome screens
walk you through the permissions.

## Use

Say "Jarvis" or "Hey Jarvis", click the orb in the top-right corner, or tap Left Control to talk. Press `Ctrl+Space` to type.
`Ctrl+Option+Esc` stops a task. More: [docs/product/jarvis-guide.md](docs/product/jarvis-guide.md).

## Permissions

- **Accessibility**: to read the screen, click and type.
- **Screen Recording**: to see the window it works in.
- **Microphone** and **Speech Recognition**: to hear you.

It never clicks or types in password managers or terminals. Browsers are controlled by default; turn any of them off
in Settings → Browsers. The fixed safety rules are in [docs/rules.md](docs/rules.md).

## Build from source

You need the Xcode Command Line Tools (Swift) and Node.js 20 or later.

```sh
npm ci --ignore-scripts
npm test
app/build.sh --install --open
```

The build signs with your "Developer ID Application" certificate if you have one, otherwise ad-hoc (macOS then asks for
the permissions again after each rebuild). The app carries its own Node: set `NODE` or put a self-contained binary from
nodejs.org at `.tools/node` (Homebrew's Node does not run on its own). Full Xcode is not needed.

## Uninstall

Quit Jarvis from the menu bar and drag it to the Trash. That keeps your settings; to remove everything, follow
[docs/uninstall.md](docs/uninstall.md).

## Credits

Jarvis is based on [OpenSkydive](https://github.com/Mars-CRM-Agent/OpenSkydive) by the OpenSkydive contributors, used
under the [MIT License](LICENSE). The app, the service and the native helper are their work. [NOTICE.md](NOTICE.md)
lists the other projects it builds on. Jarvis is not affiliated with OpenAI or with the original project.
