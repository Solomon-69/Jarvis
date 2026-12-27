// Which release number is newer (UpdateSource.isNewer); compiled together with UpdateSource.swift by test/update-number.test.js.
enum UpdateFault: Error { case offline, damaged }
let cases: [(String, String, Bool)] = [("1.0.1187", "1.0.1186", true), ("1.0.1186", "1.0.1186", false), ("1.0.999", "1.0.1000", false), ("1.0.1000", "1.0.999", true),
    ("1.1", "1.0.1186", true), ("1.0", "1.0.0", false), ("2.0.0", "1.9.9", true), ("beta", "1.0.1", false), ("", "1.0.1", false), ("1.0.x", "1.0.1", false)]
let wrong = cases.filter { UpdateSource.isNewer($0.0, than: $0.1) != $0.2 }
print(wrong.isEmpty ? "ok" : "wrong: \(wrong)")
