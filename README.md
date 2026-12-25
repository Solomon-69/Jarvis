# Open Skydive

A free, sky-blue Mac app that does tasks for you: open the command bar, say or type what you want, and it clicks and
types in your apps.

Open Skydive is a personal copy of [OpenSkydive](https://github.com/Mars-CRM-Agent/OpenSkydive) by the OpenSkydive
contributors, used under the [MIT licence](LICENSE). The app, the service and the native helper are their work. This copy
changes the colour, the name, and the money: there is no account, no plan, nothing to buy, and no connection to the
original maker's servers. It adds a small blob in the top-right corner, instant actions that need no model, fixed safety
rules, and answers to macOS pop-ups when you ask for them. [NOTICE.md](NOTICE.md) lists the other projects it builds on.

It is not affiliated with OpenAI. "Skydive" is a trademark of its owner. This copy is for personal use; a public release
would need a name of its own.

## What decides a task

1. **Instant actions** need no model: opening apps, simple sums and many settings.
2. **Claude**: press Start Claude in the app. It opens an ordinary Claude Code session that you sign in to yourself.
   Open Skydive never reads or stores that sign-in.
3. **A model on this Mac**: LM Studio, Ollama or Qwen4. It works offline.

Speech becomes text on the Mac, and answers are spoken with the Mac's own voices.

## Rules it always follows

It never asks for confirmation. It has fixed rules in code instead: see [docs/rules.md](docs/rules.md).

## Build

```sh
npm ci --ignore-scripts
npm test
app/build.sh
```

The Command Line Tools are enough; Xcode is not needed. More: [models](docs/models.md), [Claude](docs/clients/claude-code-channel.md),
[run traces](docs/run-traces.md), [uninstall](docs/uninstall.md).
