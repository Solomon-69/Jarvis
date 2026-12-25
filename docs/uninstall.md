# Uninstall Open Skydive completely

Deleting the app keeps your settings and state, so a reinstall picks them up.
App cleaner tools match files by bundle id and miss the hidden folders in your home directory. These steps
remove the rest.

## macOS

1. Quit Open Skydive from its menu bar icon. This also stops its service and native helper.
2. Reset the privacy grants while the app is still installed:

   ```sh
   for id in com.solomon.openskydive com.solomon.openskydive.native; do
     tccutil reset Accessibility "$id"; tccutil reset ScreenCapture "$id"; tccutil reset Microphone "$id"; tccutil reset SpeechRecognition "$id"
   done
   ```

   An error for an id or permission that was never granted is harmless.
3. Drag `/Applications/Open Skydive.app` to the Trash. If Open Skydive is still listed under **System Settings >
   General > Login Items**, remove it there.
4. Delete the data. This also deletes your settings, playbooks, saved keys, logs and point-shot screenshots:

   ```sh
   rm -rf ~/.local/state/open-skydive ~/.config/open-skydive \
     ~/Library/Application\ Support/Open Skydive ~/Library/Logs/Open Skydive \
     ~/Library/Caches/com.solomon.openskydive ~/Library/WebKit/com.solomon.openskydive \
     ~/Library/HTTPStorages/com.solomon.openskydive
   defaults delete com.solomon.openskydive
   ```

   `~/Pictures/Open Skydive` holds icons made for your files. Delete it only if you no longer want them.
5. Delete saved keys from the Keychain. Each command removes one item, so repeat it until it reports that the
   item could not be found:

   ```sh
   security delete-generic-password -s "Open Skydive model API key"
   security delete-generic-password -s "volcengine-speech-access-token"   # Doubao voice; skip if another tool uses it
   ```

## Windows

1. Uninstall **Open Skydive** in **Settings > Apps > Installed apps**. This removes the program, the Start menu
   entry, the `open-skydive://` link handler and the start-at-login value.
2. Delete the data (PowerShell):

   ```powershell
   Remove-Item -Recurse -Force "$env:APPDATA\Open Skydive", "$env:LOCALAPPDATA\Open Skydive"
   ```

3. In **Credential Manager > Web Credentials**, remove the entries named `Open Skydive model API key` and
   `Open Skydive Doubao ASR`.

## Connected agents

Agents you connected by hand still list the server. Remove the `open-skydive` MCP entry from each one (the file
or command is in [clients/](clients/)). If you used `open-skydive antigravity`, also remove
`open-skydive-decider` from `~/.gemini/config/mcp_config.json`. If you installed the CLI from source, run
`npm unlink -g open-skydive` and delete the checkout.
