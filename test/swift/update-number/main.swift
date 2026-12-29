// Which release number is newer (UpdateSource.isNewer); compiled together with UpdateSource.swift by test/update-number.test.js.
import Foundation
enum UpdateFault: Error { case offline, damaged }
enum AppVersion { static func page(of version: String) -> URL { URL(string: "https://example.com/\(version)")! }; static let current = "1.0" }
let cases: [(String, String, Bool)] = [("1.0.1187", "1.0.1186", true), ("1.0.1186", "1.0.1186", false), ("1.0.999", "1.0.1000", false), ("1.0.1000", "1.0.999", true),
    ("1.1", "1.0.1186", true), ("1.0", "1.0.0", false), ("2.0.0", "1.9.9", true), ("beta", "1.0.1", false), ("", "1.0.1", false), ("1.0.x", "1.0.1", false),
    ("1.1", "1.0.1279", true), ("1.0.1344", "1.1", false), ("1.10", "1.9", true), ("1.9", "1.10", false), ("1.99", "1.10", true), ("2.0", "1.99", true), ("1.99", "2.0", false), ("1.1", "1.1", false)]
let wrong = cases.filter { UpdateSource.isNewer($0.0, than: $0.1) != $0.2 }
let first = News.firstLine(of: "# Jarvis 2.0\n\n- **Stop** ends a step at once. It also lets go of keys.\n- More")
if first != "Stop ends a step at once." { print("first line: \(first ?? "none")") }
print(wrong.isEmpty ? "ok" : "wrong: \(wrong)")
