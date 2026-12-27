// Runs a maker's own program out of sight for AssistantLink: its installer, its sign-in, a question to it. What it prints is read as it
// comes; it has a time limit; and cancelling ends it together with everything it started. Nothing it prints is written anywhere.
import Foundation

final class AssistantRun: @unchecked Sendable {
    struct Result { var code: Int32 = -1, text = "", timedOut = false, cancelled = false; var ok: Bool { code == 0 && !timedOut && !cancelled } }

    private let process = Process(), input = Pipe(), output = Pipe(), lock = NSLock()
    private var text = "", over = false, timedOut = false, cancelled = false

    /// `terminal`: the program wants a terminal to talk to; it gets one that nobody sees. `asks`: something may be typed for it (`say`). The
    /// others get no input at all: Codex waits for the end of an open one before it answers, and so never did (27 Dec 2026).
    init(_ program: URL, _ arguments: [String], environment extra: [String: String] = [:], terminal: Bool = false, asks: Bool = false) {
        process.executableURL = terminal ? URL(fileURLWithPath: "/usr/bin/script") : program
        process.arguments = terminal ? ["-q", "/dev/null", program.path] + arguments : arguments
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        var env = ProcessInfo.processInfo.environment.filter { ["HOME", "USER", "LOGNAME", "TMPDIR", "LANG", "SHELL", "__CF_USER_TEXT_ENCODING"].contains($0.key) }
        env["PATH"] = "\(program.deletingLastPathComponent().path):\(home)/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        env["TERM"] = "xterm-256color"
        process.environment = env.merging(extra) { $1 }
        process.currentDirectoryURL = FileManager.default.temporaryDirectory
        process.standardInput = asks || terminal ? input : FileHandle.nullDevice
        (process.standardOutput, process.standardError) = (output, output)
    }

    /// Runs to its end. `heard`: everything printed so far, each time there is more.
    func run(limit: TimeInterval, heard: @escaping @Sendable (String) -> Void = { _ in }) async -> Result {
        await withTaskCancellationHandler {
            await withCheckedContinuation { done in
                output.fileHandleForReading.readabilityHandler = { [weak self] h in
                    guard let self, case let data = h.availableData, !data.isEmpty else { h.readabilityHandler = nil; return }
                    let all = self.lock.withLock { self.text = String((self.text + Self.plain(String(decoding: data, as: UTF8.self))).suffix(40_000)); return self.text }
                    heard(all)
                }
                process.terminationHandler = { [weak self] p in
                    guard let self else { return }
                    // The last words may still be on their way.
                    DispatchQueue.global().asyncAfter(deadline: .now() + 0.15) {
                        self.output.fileHandleForReading.readabilityHandler = nil
                        done.resume(returning: self.lock.withLock { self.over = true; return Result(code: p.terminationStatus, text: self.text, timedOut: self.timedOut, cancelled: self.cancelled) })
                    }
                }
                do { try process.run() } catch { process.terminationHandler = nil; done.resume(returning: Result(text: error.localizedDescription)); return }
                if lock.withLock({ cancelled }) { end() } // the cancel came a moment before it ran
                DispatchQueue.global().asyncAfter(deadline: .now() + limit) { [weak self] in
                    guard let self, self.lock.withLock({ if self.over { return false }; self.timedOut = true; return true }) else { return }
                    self.end()
                }
            }
        } onCancel: { cancel() }
    }

    /// Types a line for it: the code from the maker's page. It is passed on and forgotten.
    func say(_ line: String) { try? input.fileHandleForWriting.write(contentsOf: Data((line + "\n").utf8)) }

    func cancel() {
        guard lock.withLock({ if over { return false }; cancelled = true; return true }) else { return }
        end()
    }

    private func end() {
        guard process.isRunning else { return }
        let all = Self.family(process.processIdentifier)
        all.reversed().forEach { kill($0, SIGTERM) }
        DispatchQueue.global().asyncAfter(deadline: .now() + 1.5) { all.filter { kill($0, 0) == 0 }.forEach { kill($0, SIGKILL) } }
    }

    /// It and everything it started.
    private static func family(_ pid: pid_t) -> [pid_t] {
        var kids = [pid_t](repeating: 0, count: 256)
        let n = Int(proc_listchildpids(pid, &kids, Int32(kids.count * MemoryLayout<pid_t>.size)))
        return [pid] + kids.prefix(max(0, min(n, kids.count))).filter { $0 > 0 }.flatMap(family)
    }

    /// Without the colours and cursor moves of a terminal.
    private static func plain(_ s: String) -> String {
        s.replacingOccurrences(of: "\u{1B}\\[[0-9;?]*[ -/]*[@-~]|\u{1B}\\][^\u{07}\u{1B}]*(?:\u{07}|\u{1B}\\\\)|\u{1B}[()][A-Z0-9]|\u{1B}[=>78]", with: "", options: .regularExpression).replacingOccurrences(of: "\r", with: "\n")
    }
}
