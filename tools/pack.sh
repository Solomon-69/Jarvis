#!/bin/zsh
# The finished app and the timed jobs in one folder, for a Mac without this repository: tools/pack.sh <folder>
set -e
cd "${0:A:h}/.."
out="${1:?a folder}"; app=/Applications/Jarvis.app
[[ -d "$app" ]] || { echo "Jarvis is not installed here"; exit 1; }
codesign --verify --deep --strict "$app"
mkdir -p "$out"
ditto -c -k --keepParent "$app" "$out/Jarvis.zip.new" && mv -f "$out/Jarvis.zip.new" "$out/Jarvis.zip"
test="$out/Speed test"
mkdir -p "$test/bench/hard/media" "$test/src"
cp bench/hard/*.js "$test/bench/hard/"
for f in "${TMPDIR:-/tmp}"/jarvis-hard-*(N); do cp "$f" "$test/bench/hard/media/${${f:t}#jarvis-hard-}"; done
rsync -a --delete src/ "$test/src/"
echo '{"type":"module"}' > "$test/package.json"
cat > "$test/run.sh" <<'R'
#!/bin/zsh
# Times the jobs on the installed Jarvis: run.sh <name for the results> [job ...]. Waits while someone uses the Mac.
cd "${0:A:h}"
HARD_OUT="${0:A:h}/results" /Applications/Jarvis.app/Contents/Resources/runtime/node bench/hard/run.js 18950 "$@"
R
chmod +x "$test/run.sh"
cp tools/sign-app.sh "$out/sign-app.sh"
(cd "$out" && shasum -a 256 Jarvis.zip > Jarvis.zip.sha256)
du -sh "$out/Jarvis.zip" "$test" | cat
