import Foundation

public enum AddressField {
    /// The same page: "http" or "https", "www." and a last "/" make no difference.
    public static func same(_ a: String, _ b: String) -> Bool {
        let plain = { (s: String) in s.replacingOccurrences(of: "^https?://(www\\.)?|/$", with: "", options: .regularExpression) }
        return !a.isEmpty && plain(a) == plain(b)
    }

    /// The field still shows the address of the page (Safari: only its site), or nothing: nobody is typing in it.
    public static func untouched(_ value: String, url: String) -> Bool {
        let v = value.trimmingCharacters(in: .whitespaces)
        return v.isEmpty || url.contains(v) || (url.removingPercentEncoding ?? url).contains(v)
    }
}
