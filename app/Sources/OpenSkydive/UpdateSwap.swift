// Puts a downloaded version in the place of the running app. The folder Jarvis.app itself stays and only its Contents change: a new
// folder is another app for the Dock, which then shows two icons. The old Contents are kept until the new ones have been verified.
import AppKit
import Security

enum UpdateSwap {
    static func canReplace(_ app: URL) -> Bool {
        app.pathExtension == "app" && !app.path.contains("/AppTranslocation/") && FileManager.default.isWritableFile(atPath: app.path)
    }

    static func workFolder(beside place: URL = Bundle.main.bundleURL) throws -> URL {
        try FileManager.default.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: place, create: true)
    }

    /// The app inside the zip: the same developer and id as this one, whole, accepted by Apple, and really of that version.
    static func unpack(_ zip: URL, version: String) throws -> URL {
        let folder = zip.deletingLastPathComponent().appendingPathComponent("new")
        guard run("/usr/bin/ditto", "-x", "-k", zip.path, folder.path) else { throw UpdateFault.damaged }
        let app = folder.appendingPathComponent("Jarvis.app")
        let info = NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist"))
        guard info?["CFBundleShortVersionString"] as? String == version else { throw UpdateFault.damaged }
        guard isOurs(app), run("/usr/sbin/spctl", "--assess", "--type", "execute", app.path) else { throw UpdateFault.foreign }
        return app
    }

    /// Meets the running app's own signing rule (id and developer), with every nested program intact.
    static func isOurs(_ app: URL) -> Bool {
        var me: SecCode?, mine: SecStaticCode?, rule: SecRequirement?, new: SecStaticCode?
        guard SecCodeCopySelf([], &me) == errSecSuccess, let me,
              SecCodeCopyStaticCode(me, [], &mine) == errSecSuccess, let mine,
              SecCodeCopyDesignatedRequirement(mine, [], &rule) == errSecSuccess, let rule,
              SecStaticCodeCreateWithPath(app as CFURL, [], &new) == errSecSuccess, let new else { return false }
        let flags = SecCSFlags(rawValue: kSecCSCheckAllArchitectures | kSecCSCheckNestedCode | kSecCSStrictValidate)
        return SecStaticCodeCheckValidity(new, flags, rule) == errSecSuccess
    }

    /// Starts the script that waits for these processes to end, changes the Contents and opens the app; if anything fails the old ones return.
    static func replaceAfterQuit(_ app: URL, with new: URL, folder: URL, waitFor pids: [pid_t] = [getpid()], reopen: Bool) throws {
        let script = """
        app=$1; new=$2; work=$3; pids=$4; reopen=$5
        for pid in $pids; do
          for i in $(seq 1 150); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
          kill -0 "$pid" 2>/dev/null && { rm -rf "$work"; exit 1; }
        done
        mkdir -p "$app/Contents"
        if mv "$app/Contents" "$work/old"; then
          if mv "$new/Contents" "$app/Contents" && /usr/bin/codesign --verify --deep --strict "$app"; then :
          else [ -e "$app/Contents" ] && mv "$app/Contents" "$work/bad"; mv "$work/old" "$app/Contents"; fi
        fi
        touch "$app"
        [ "$reopen" = 1 ] && /usr/bin/open -g "$app"
        rm -rf "$work"
        """
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/sh")
        task.arguments = ["-c", script, "jarvis-update", app.path, new.path, folder.path, pids.map(String.init).joined(separator: " "), reopen ? "1" : "0"]
        try task.run()
    }

    static func run(_ tool: String, _ arguments: String...) -> Bool {
        let task = Process()
        task.executableURL = URL(fileURLWithPath: tool)
        task.arguments = arguments
        task.standardOutput = FileHandle.nullDevice
        task.standardError = FileHandle.nullDevice
        do { try task.run() } catch { return false }
        task.waitUntilExit()
        return task.terminationStatus == 0
    }
}
