# Uninstall Cielito completely

Deleting the app keeps your settings and state, so a reinstall picks them up.
App cleaner tools match files by bundle id and miss the hidden folders in your home directory. These steps
remove the rest.

## macOS

1. Quit Cielito from its menu bar icon. This also stops its service and native helper.
2. Reset the privacy grants while the app is still installed:

   ```sh
   for id in com.solomon.macpilot com.solomon.macpilot.native; do
     tccutil reset Accessibility "$id"; tccutil reset ScreenCapture "$id"; tccutil reset Microphone "$id"; tccutil reset SpeechRecognition "$id"
   done
   ```

   An error for an id or permission that was never granted is harmless.
3. Drag `/Applications/Cielito.app` to the Trash. If Cielito is still listed under **System Settings >
   General > Login Items**, remove it there.
4. Delete the data. This also deletes your settings, playbooks, saved keys, logs and point-shot screenshots:

   ```sh
   rm -rf ~/.local/state/cielito ~/.config/cielito \
     ~/Library/Application\ Support/Cielito ~/Library/Logs/Cielito \
     ~/Library/Caches/com.solomon.macpilot ~/Library/WebKit/com.solomon.macpilot \
     ~/Library/HTTPStorages/com.solomon.macpilot
   defaults delete com.solomon.macpilot
   ```

   `~/Pictures/Cielito` holds icons made for your files. Delete it only if you no longer want them.
5. Delete saved keys from the Keychain. Each command removes one item, so repeat it until it reports that the
   item could not be found:

   ```sh
   security delete-generic-password -s "Cielito model API key"
   security delete-generic-password -s "volcengine-speech-access-token"   # Doubao voice; skip if another tool uses it
   ```

## Windows

1. Uninstall **Cielito** in **Settings > Apps > Installed apps**. This removes the program, the Start menu
   entry, the `cielito://` link handler and the start-at-login value.
2. Delete the data (PowerShell):

   ```powershell
   Remove-Item -Recurse -Force "$env:APPDATA\Cielito", "$env:LOCALAPPDATA\Cielito"
   ```

3. In **Credential Manager > Web Credentials**, remove the entries named `Cielito model API key` and
   `Cielito Doubao ASR`.

## Connected agents

Agents you connected by hand still list the server. Remove the `cielito` MCP entry from each one (the file
or command is in [clients/](clients/)). If you used `cielito antigravity`, also remove
`cielito-decider` from `~/.gemini/config/mcp_config.json`. If you installed the CLI from source, run
`npm unlink -g cielito` and delete the checkout.
