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
let out: [String: Any] = [
    "ukA": code(uk, "a"), "frA": code(fr, "a"), "frQ": code(fr, "q"), "frW": code(fr, "w"), "frZ": code(fr, "z"), "deZ": code(de, "z"),
    "frDigitNeedsShift": table("com.apple.keylayout.French", false)["1"]?.shift ?? false, "lostLettersAreComplete": again == .complete,
]
print(String(data: try JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
