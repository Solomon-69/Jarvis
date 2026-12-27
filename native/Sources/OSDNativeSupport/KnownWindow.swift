import CoreGraphics

/// A window of an app as the window server tells it, for a press that asks the app nothing (OSDNative/Quick.swift).
public struct KnownWindow: Sendable {
    public let id: UInt32, frame: CGRect
    public init(id: UInt32, frame: CGRect) { self.id = id; self.frame = frame }

    /// Whether another window of the same app lies over `point`, where `windows` are the app's on the screen, the front one first.
    /// A window that is not on the screen (another desktop) is covered by nothing.
    public static func covered(_ point: CGPoint, window: UInt32, by windows: [KnownWindow]) -> Bool {
        guard windows.contains(where: { $0.id == window }) else { return false }
        return windows.first { $0.frame.contains(point) }.map { $0.id != window } ?? false
    }

    /// Whether `query` is one of an app's own names: its bundle id, its name in the user's language, its name on the disk.
    public static func means(_ query: String, _ names: [String?]) -> Bool {
        !query.isEmpty && names.contains { $0?.lowercased() == query.lowercased() }
    }
}
