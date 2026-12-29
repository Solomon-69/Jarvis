// Whose press it is. One from the hardware has no sender; Screen Sharing, Universal Control and helpers for people who can't use a mouse send
// theirs as a program, and those are a hand as well. Only Jarvis's own programs click for a task: the app, its helper, its node, and osascript.
import Darwin
import Foundation

enum PressSender {
    static func isHand(_ pid: pid_t) -> Bool { pid == 0 || !isOurs(path(pid)) }

    static func isOurs(_ path: String, app: String = Bundle.main.bundlePath) -> Bool {
        path.hasPrefix(app + "/") || path.hasSuffix("/osascript") || path.hasSuffix("/node") || path.contains("JarvisHelper")
    }

    private static func path(_ pid: pid_t) -> String {
        var name = [CChar](repeating: 0, count: 4096)
        return proc_pidpath(pid, &name, UInt32(name.count)) > 0 ? String(cString: name) : ""
    }
}
