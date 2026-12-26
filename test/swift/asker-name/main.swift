// Checks native/Sources/OSDNative/AskerName.swift with the sentences of macOS (TCC.framework). Built and run by test/asker-name.test.js.
import Foundation

let cases: [(String, String)] = [
    ("“Voice Memos” would like to use your current location.", "Voice Memos"),
    ("Allow “Jarvis” to add events to your calendar?", "Jarvis"),
    ("Allow “Jarvis” full access to your calendar?", "Jarvis"),
    ("Autoriser «\u{a0}Jarvis\u{a0}» à ajouter des évènements à votre calendrier ?", "Jarvis"),
    ("¿Permitir que Jarvis añada eventos a tu calendario?", "Jarvis"),
    ("¿Permitir que Jarvison añada eventos a tu calendario?", ""),
    ("¿Permitir que Notas acceda a tu calendario?", ""),
    ("Allow the virtual machine applications below to have unrestricted access to networking?", ""),
    ("Do you want “Jarvis” to go?", ""),
]
let bad = cases.filter { AskerName.find($0.0, own: "Jarvis") != $0.1 }.map { "\($0.0): \(AskerName.find($0.0, own: "Jarvis"))" }
print(bad.isEmpty ? "ok" : bad.joined(separator: "\n"))
