import Foundation

public enum AddressField {
    /// The field still shows the address of the page (Safari: only its site), or nothing: nobody is typing in it.
    public static func untouched(_ value: String, url: String) -> Bool {
        let v = value.trimmingCharacters(in: .whitespaces)
        return v.isEmpty || url.contains(v) || (url.removingPercentEncoding ?? url).contains(v)
    }
}
