# Jarvis guide

<!-- updatedAt: 2026-12-25 -->

## Overview
<!-- keywords: 功能,介绍,介紹,说明,說明,能做什么,能做什麼,可以做什么,怎么用,怎麼用,使用,是什么,是什麼,overview,capabilities,features,help,what can you do,what is jarvis,how to use,功能介绍 -->

Jarvis is a free, open-source (MIT) assistant for the Mac. Say or type what you want and it does it in your apps.
It lives as a small orb in the middle of the top edge of the screen for as long as the app is open. The orb is faded at rest,
and solid and pulsing while it listens or works. Point at it and it opens to the left, showing the model in use and
buttons to talk, type, turn spoken answers on or off, and open Settings. They stay for as long as the
pointer is anywhere near the orb or the buttons.

Jarvis is based on the OpenSkydive project and is not affiliated with OpenAI.

## Talking and typing
<!-- keywords: 说话,說話,语音,語音,打字,输入,輸入,命令栏,命令列,指令栏,指令列,快捷键,快捷鍵,热键,熱鍵,talk,speak,type,typing,voice,orb,command bar,shortcut,hotkey,hey jarvis,wake word -->

- **Talk:** say "Jarvis" or "Hey Jarvis" and then what you want, click the orb, or tap Left Control on its own. Tap it again to send,
  or hold it while you talk. Speech is also sent after you stop talking for a moment.
- **Type:** press `Ctrl+Space`, or point at the orb and press the keyboard button. A bar opens in the middle of the screen.
- **Its name:** it always listens for it while the app is open, and starts listening again by itself after sleep, a locked
  screen, or another microphone. Settings → Voice says what it is doing now. After the name, go on talking without it; two
  minutes after the last request or answer (five while a task runs) it waits for its name again.
- **Change the keys:** Settings → Shortcuts, or say it, e.g. "change the voice key to Right Command" or
  "把打开命令条改成 Alt+空格".
- **The orb's place:** the middle of the top edge is its home. Where an app has buttons, text or anything else there, it goes to the
  nearest free place and stays until you change apps or something comes under it. Drag it anywhere to keep it there; drop it
  in the corner, or switch on Settings → General → "It makes room by itself", and it looks after itself again.
- **Dock icon:** clicking it opens Settings.

## The blue pointer and your mouse
<!-- keywords: 鼠标,滑鼠,光标,游标,游標,看不到鼠标,看不到滑鼠,没有鼠标,沒有滑鼠,虚拟鼠标,虛擬滑鼠,暂停,暫停,cursor,pointer,mouse,blue,cannot see cursor,invisible cursor,missing cursor,pause,touch -->

While Jarvis works, your own Mac pointer turns navy blue and moves to each step. There is no second pointer.

- **Touch the mouse, trackpad or keyboard and Jarvis pauses.** The pointer is yours. It carries on by itself shortly
  after you let go.
- **Speed:** Settings → General → Mouse speed.
- **No blue pointer?** It only shows while a task is being carried out. If nothing moves at all, check the permissions
  and that a brain is chosen.
- With the orb turned off (Settings → General), you get a command bar at the top and a named cursor for each agent.

## Stopping and changing a task
<!-- keywords: 停止,取消,打断,打斷,stop,cancel,steer,interrupt,undo -->

- **Stop:** press `Ctrl+Option+Esc`, press the Stop button, or tap the voice key while a task runs. `Esc` in the bar
  stops listening first, then the task.
- **Change course:** say or type a new message while a task runs.

## Choosing a brain
<!-- keywords: 模型,大脑,本地模型,claude,chatgpt,codex,gemini,antigravity,ollama,lm studio,qwen,decider,model,brain,planner,provider,offline -->

Pick in Settings → Model who decides what to do:
- **Claude, ChatGPT or Gemini:** through the maker's own program (Claude Code, Codex, Antigravity) with your own
  sign-in. If it is missing or signed out, Terminal opens once so you can install it and sign in yourself. Jarvis never
  reads or stores that sign-in.
- **On this Mac:** a model you download once. Private, no sign-in, works offline.
- Simple things such as opening an app need no model.

## Voice
<!-- keywords: 语音,語音,声音,聲音,听写,聽寫,词表,詞表,whisper,sensevoice,parakeet,dictation,speech,voice model,vocabulary,speaker,microphone,麦克风,麥克風 -->

- Settings → Voice has the speech models: Apple dictation (built in) and others you can add or download.
- **Voice feedback** reads out what it starts and the result. Say "stop talking" or use the speaker button to turn it off.
- A vocabulary list helps with names that are often misheard, and "Rewrite what I say before sending" tidies your words.

## Other apps and agents (MCP)
<!-- keywords: mcp,接入,连接,連接,客户端,客戶端,agent,client,connect,multi-agent,claude code -->

Other AI agents on this Mac can use Jarvis over MCP at `http://127.0.0.1:18950/mcp`. Settings → Connected Agents shows
how to connect them and what they have done. The service only answers on this Mac.

**Claude Code:** Settings → Connected Agents → Claude Code has three steps: find it, press Connect, try it. Jarvis is orange
(orb, pointer, Dock icon and Settings) while Claude works the Mac, and blue again when Claude gives it back with the tool
`release`, or 20 seconds after its last call.
