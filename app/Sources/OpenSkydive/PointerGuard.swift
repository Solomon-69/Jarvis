// macOS keeps Jarvis's pointer when Jarvis is gone. A quit puts the person's own back; a crash or a forced quit has no time for it. So a
// second, tiny process of this app sleeps on a pipe that the app holds open: the pipe closes the moment the app ends, however it ends.
import AppKit

enum PointerGuard {
    static let flag = "--pointer-guard"
    /// Held for the life of the app.
    @MainActor private static var line: Pipe?

    @MainActor static func start() {
        guard line == nil, !QuietHarness.on, let me = Bundle.main.executableURL else { return }
        let pipe = Pipe(), p = Process()
        // Only the watcher gets the reading end: another child of the app that kept the writing end would keep the watcher asleep.
        _ = fcntl(pipe.fileHandleForWriting.fileDescriptor, F_SETFD, FD_CLOEXEC)
        p.executableURL = me
        p.arguments = [flag]
        p.standardInput = pipe
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        do { try p.run(); line = pipe } catch { NSLog("Jarvis: no pointer watcher: \(error)") }
    }

    /// In the watcher: sleeps until the app is gone.
    static func wait() -> Never {
        signal(SIGINT, SIG_IGN)
        signal(SIGTERM, SIG_IGN) // "end every Jarvis" reaches it as well; it goes by itself a moment after the app
        while let d = try? FileHandle.standardInput.read(upToCount: 1), !d.isEmpty {}
        MainActor.assumeIsolated {
            NSApplication.shared.setActivationPolicy(.prohibited)
            PointerSkin.rescue()
            RunLoop.main.run(until: Date().addingTimeInterval(0.2)) // the picture is on the screen before this process goes
        }
        exit(0)
    }
}
