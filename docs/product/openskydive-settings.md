# Open Skydive settings, permissions and troubleshooting

<!-- updatedAt: 2026-12-19 -->

## Permissions and onboarding (macOS)
<!-- keywords: 权限,權限,辅助功能,輔助使用,录屏,錄影,屏幕录制,螢幕錄製,麦克风,麥克風,引导,引導,拖拽,拖曳,无法操作,無法操作,开了权限,開了權限,permission,accessibility,screen recording,microphone,onboarding,grant -->

Open Skydive's default macOS executor is its own bundled helper (`OpenSkydiveHelper.app` inside
`Open Skydive.app`). It needs **no ChatGPT or Codex app, account or sign-in**.

Three macOS permissions are requested during onboarding:
1. **Accessibility (辅助功能 / 輔助使用):** lets Open Skydive read UI elements and click or type in
   background apps without moving your pointer.
2. **Screen Recording (屏幕录制 / 螢幕錄製):** lets Open Skydive capture the target app's window
   (even behind other windows) via ScreenCaptureKit.
3. **Microphone (麦克风 / 麥克風):** used only while you speak a command in the command bar.

**Important after granting permissions:**
- If Open Skydive does not appear in a System Settings privacy list, drag the Open Skydive app tile
  from the onboarding helper panel directly into the list and switch it on.
- After toggling Accessibility or Screen Recording on macOS, **quit Open Skydive completely and
  reopen it once** if actions or the virtual cursor still do not respond.
- You can reopen the permissions screen anytime via `open-skydive://permissions` or the menu bar.

## Command bar, shortcuts and voice input
<!-- keywords: 命令栏,命令列,指令栏,指令列,快捷键,快捷鍵,热键,熱鍵,语音,語音,说话,說話,停止,打断,打斷,whisper,sensevoice,parakeet,词表,詞表,command bar,shortcut,hotkey,voice,speech,stop,steer,dictation -->

- **Open / close command bar:** `Ctrl+Space` on macOS, `Ctrl+Alt+Space` on Windows (defaults; customizable in Settings → Shortcuts).
  Clicking the Dock icon also toggles the command bar.
- **Voice input:** tap Left Control (macOS) or Left Alt (Windows) anywhere to start speaking, or hold it while speaking
  (customizable in Settings, or by telling Open Skydive e.g. "change voice key to Right Ctrl"). Open Skydive supports local voice models (Whisper, SenseVoice, Parakeet)
  downloadable directly in Settings → Voice, plus editable voice vocabulary replacements and optional
  rewrite before sending.
- **Steer or stop a run:** type or speak a new message while a task runs to steer it immediately;
  press `Ctrl+Option+Esc` (macOS) or `Ctrl+Alt+Esc` (Windows) to stop a run at any time.
- **Change shortcuts by typing or speaking:** say e.g. "把语音键改成右 Ctrl", "把打开命令条改成 Alt+空格", "快捷键恢复默认" or "改回去" to undo. The stop shortcut cannot be cleared, and conflicts are rejected with a suggestion.

## Models, vision and deciding agents
<!-- keywords: 模型,视觉,視覺,本地模型,gemini,live,视频流,視訊串流,ollama,lm studio,qwen,claude,antigravity,decider,model,vision,planner,provider,api key,streaming -->

- **Vision and built-in planner:** works with any OpenAI-compatible endpoint with image input —
  local models (Qwen4, Ollama, LM Studio, vLLM, llama.cpp) or hosted gateways, configured in
  Settings → Model.
- **External command-bar decider:** start Claude in Settings → Model (or run `open-skydive claude`) to
  let your own Claude Code session decide command-bar tasks; without it, the model you picked decides.

## In-place settings and interface language
<!-- keywords: 设置,設定,语言,語言,中文,英文,简体,簡體,繁体,繁體,放大,缩小,縮小,输入框,輸入框,程序坞,程式塢,settings,language,resize,bar size,dock,in-place -->

Open Skydive ships in **English**, **简体中文** and **繁體中文**. You can adjust settings either in
Settings (`open-skydive://settings`) or by telling the command bar directly:
- **Open settings:** ask "open Open Skydive settings" / "打开设置".
- **Change language, Dock icon or voice options in place:** e.g. "把 Open Skydive 的语言换成中文"
  or "follow system language". On macOS, interface language updates immediately without relaunching;
  on Windows, restart from the tray icon to apply a new language.
- **Resize the command bar:** e.g. "把这个输入框变大/变小一点".
- **Move, lock or reset the command bar:** e.g. "把输入框移到左上角", "锁定当前位置", "解除锁定", "重置居中". Dragging
  also moves it and the place is kept; once locked, dragging does not move it. Settings → General has the
  "Lock position" switch and the "Reset to center" button.

## Is Open Skydive free?
<!-- keywords: 免费,免費,收费,收費,付费,付費,要钱,要錢,不是免费,不是免費,价格,價格,多少钱,多少錢,套餐,方案,充值,儲值,额度,額度,积分,點數,试用,試用,本地模型,托管模型,託管模型,订阅,訂閱,free,is it free,price,pricing,cost,plan,plans,credits,top up,top-up,trial,hosted model,local model,subscription,quota,limit -->

**Yes. Everything is free.** There is no account, no plan, no credits and nothing to buy. Tasks are decided by a brain
you choose in Settings → Model:
- **Instant actions:** opening apps, simple sums and many settings need no model at all.
- **Claude:** press Start Claude. It opens a normal Claude Code session that you sign in to yourself, with the Claude
  plan you already have.
- **A model on this Mac:** LM Studio, Ollama or the built-in Qwen4 preset. It works offline.

Speech is turned into text on this Mac, and answers are spoken with the Mac's own voices.

## Platforms and safety defaults
<!-- keywords: 平台,windows,win,macos,mac,linux,安全,浏览器,瀏覽器,终端,終端,密码,密碼,隐私,隱私,platform,safety,security,blocked,browser,terminal,password manager,localhost -->

- **macOS:** native service, MCP endpoint, `OpenSkydiveHelper.app` executor, menu-bar app and
  command bar.
- **Safety defaults:**
  - The local service listens only on `127.0.0.1:18950` and refuses browser `Origin` requests.
  - `OPENSKYDIVE_TOKEN` optionally requires a bearer token.
  - Browsers, password managers and terminals are never approved for automated control by default.

## Troubleshooting and `open-skydive doctor`
<!-- keywords: 排查,故障,报错,報錯,错误,錯誤,不能用,没反应,沒反應,不工作,诊断,診斷,doctor,troubleshoot,error,not working,fix,support,客服 -->

When something does not work as expected:
1. **Run `open-skydive doctor`** in Terminal to check the native executor, Accessibility/Screen
   Recording status and the configured vision provider.
2. **Cursor not visible:** remember the virtual cursor only appears during active `act` steps (not
   while idle) and fades after ~3.5 s. Quit and reopen Open Skydive after granting permissions, make
   sure the desktop app is running when using MCP, and confirm a model or decider is configured.
3. **App did not respond:** check whether the target app is a restricted category (browser, terminal,
   password manager) or requires foreground mode (e.g. WeChat on macOS, or Chromium/Electron on
   Windows).
