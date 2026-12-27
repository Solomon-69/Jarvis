# Jarvis settings, permissions and troubleshooting

<!-- updatedAt: 2026-12-25 -->

## Permissions and onboarding (macOS)
<!-- keywords: 权限,權限,辅助功能,輔助使用,录屏,錄影,屏幕录制,螢幕錄製,麦克风,麥克風,引导,引導,拖拽,拖曳,无法操作,無法操作,开了权限,開了權限,permission,permissions,accessibility,screen recording,microphone,onboarding,grant -->

Jarvis needs no ChatGPT or Codex app to see and click: it has its own helper. macOS asks for:
1. **Accessibility:** to read what is on screen, click and type.
2. **Screen Recording:** to see the window it works in.
3. **Microphone** (and Speech Recognition): to hear you.

If Jarvis is not in a list in System Settings, drag its tile from the welcome panel into the list and switch it on.
If things still do not respond after switching a permission on, quit Jarvis completely and open it again.
The permissions screen can be opened again at any time: ask for it, or open `jarvis://permissions`.

## Changing settings
<!-- keywords: 设置,設定,语言,語言,中文,英文,简体,簡體,繁体,繁體,放大,缩小,縮小,输入框,輸入框,程序坞,程式塢,settings,language,resize,bar size,dock -->

Open Settings from the orb or the Dock icon, or say "open Jarvis settings" / "打开设置".
You can also just say what to change:
- **Language** (English, 简体中文, 繁體中文): "把 Jarvis 的语言换成中文" or "follow system language".
- **Command bar:** "make the bar smaller", "lock your position", "move to the top left", "reset to center".
- **Dock icon:** Settings → General → Show Jarvis in the Dock.
- **Update Jarvis:** Settings → General → About → Check for updates, or the same line in the menu bar menu. Jarvis downloads the new
  version, checks it, closes and opens again. A downloaded version that is opened moves into Applications and replaces an older one.

## What Jarvis never does
<!-- keywords: 安全,隐私,隱私,浏览器,瀏覽器,终端,終端,密码,密碼,safety,security,privacy,blocked,never,browser,terminal,password,password manager -->

- It never clicks or types in password managers (Passwords, Keychain Access, 1Password and others), terminals
  (Terminal, iTerm) or iPhone Mirroring. It can still open or quit them.
- Browsers are controlled by default, and they hold your signed-in accounts. Turn off any browser in
  Settings → Browsers.
- It does not take your sign-in for Claude, ChatGPT or Gemini.

## Troubleshooting
<!-- keywords: 排查,故障,报错,報錯,错误,錯誤,不能用,没反应,沒反應,不工作,诊断,診斷,troubleshoot,error,not working,fix,support,service stopped -->

1. **Nothing happens:** check Accessibility and Screen Recording, then quit Jarvis and open it again.
2. **It says the service stopped:** open Settings → Service and restart it.
3. **It does not understand the task:** check that a brain is chosen in Settings → Model and shows as ready.
4. **It does not hear you:** check Microphone, and what Settings → Voice says under "Hey Jarvis". `~/.local/state/jarvis/listening.log` has every change.
5. **One app will not respond:** see "What Jarvis never does".

## Is Jarvis free?
<!-- keywords: 免费,免費,收费,收費,付费,付費,要钱,要錢,不是免费,不是免費,价格,價格,多少钱,多少錢,套餐,方案,充值,儲值,额度,額度,积分,點數,试用,試用,订阅,訂閱,free,is it free,price,pricing,cost,plan,plans,credits,top up,top-up,trial,hosted model,local model,subscription,quota,limit -->

**Yes. Everything is free.** Jarvis has no account, no plan, no credits and nothing to buy. Claude, ChatGPT or Gemini run
on your own sign-in, under whatever plan you already have with them. A model on this Mac costs nothing and works offline.
