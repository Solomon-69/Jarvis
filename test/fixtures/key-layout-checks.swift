// Built with KeyLayout.swift and PartialLanding.swift by test/key-layout.test.js: prints one line of JSON.
import Carbon
import Foundation

func table(_ id: String, _ command: Bool = true) -> KeyLayout.Table {
    let all = TISCreateInputSourceList([kTISPropertyInputSourceID: id] as CFDictionary, true).takeRetainedValue() as! [TISInputSource]
    return all.first.map { KeyLayout.table($0, command: command) } ?? [:]
}
let uk = table("com.apple.keylayout.British"), fr = table("com.apple.keylayout.French"), de = table("com.apple.keylayout.German")
func code(_ t: KeyLayout.Table, _ c: Character) -> Int { t[c].map { Int($0.code) } ?? -1 }
let again = PartialLanding.evaluate(before: "move it down a bit", after: "move it down a tmove it down a bit", wanted: "move it down a bit")
// Every shortcut on five real layouts is the letter that was meant, and none but cmd+q quits. English places as in KeyInput.swift.
var wrong: [String] = []
for name in ["British", "US", "French", "German", "Dvorak"] {
    let t = table("com.apple.keylayout." + name)
    if t.isEmpty { wrong.append("no layout \(name)") }
    for ch in "abcdefghijklmnopqrstuvwxyz0123456789,.-" {
        guard let k = KeyLayout.pick(ch, command: true, in: t, english: uk[ch]) else { wrong.append("\(name) \(ch): none"); continue }
        if t[ch]?.code != k.code || t[ch]?.shift != k.shift { wrong.append("\(name) \(ch)") }
        if ch != "q", !k.shift, KeyLayout.types(k.code, in: t) == "q" { wrong.append("\(name) \(ch) quits") }
    }
}
// A character the layout does not have: its English place, but never one that quits or closes the window.
let lost = fr.filter { !["a", "z", "s"].contains($0.key) }
let refused = ["a", "z"].allSatisfy { KeyLayout.pick($0, command: true, in: lost, english: uk[$0]) == nil }
let kept = KeyLayout.pick("s", command: true, in: lost, english: uk["s"]).map { Int($0.code) } ?? -1
let out: [String: Any] = [
    "wrong": wrong, "refused": refused, "kept": kept,
    "ukA": code(uk, "a"), "frA": code(fr, "a"), "frQ": code(fr, "q"), "frW": code(fr, "w"), "frZ": code(fr, "z"), "deZ": code(de, "z"),
    "frDigitNeedsShift": table("com.apple.keylayout.French", false)["1"]?.shift ?? false, "lostLettersAreComplete": again == .complete,
]
print(String(data: try JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
