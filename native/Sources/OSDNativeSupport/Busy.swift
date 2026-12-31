import CoreAudio
import Darwin
import Foundation
import IOKit.pwr_mgt

/// What an app would stop if it were closed: a call, a recording, a film or a download. Asked of macOS, not of the app, and of its helper processes too
/// (a call or a song of many apps runs in one of those). Solomon, 30 Dec 2026: such an app is only put out of sight.
public enum Busy {
    /// The first reason found, or nil. Whatever cannot be asked counts as busy.
    public static func why(pid: pid_t) -> String? {
        let all = family(of: pid)
        for p in all {
            if audio(pid: p, kAudioProcessPropertyIsRunningOutput) { return "sound is coming out of it" }
            if audio(pid: p, kAudioProcessPropertyIsRunningInput) { return "it is listening: a call or a recording" }
        }
        if awake(among: Set(all)) { return "it keeps the Mac awake for something that is going on" }
        return all.contains { p in openFiles(of: p).contains(where: isPart) } ? "a download is not finished" : nil
    }

    /// Does it show web pages of the user? Any browser says in its own file that it opens web addresses, whatever it is called; a website
    /// kept as an app says so by its identifier. Quit, both lose the open pages and what a page keeps only while it runs (31 Dec 2026).
    public static func holdsPages(id: String?, info: [String: Any]?) -> Bool {
        if let id, id.range(of: #"^com\.apple\.Safari\.WebApp\.|^(?:com\.google\.Chrome|com\.microsoft\.edgemac|com\.brave\.Browser|com\.vivaldi\.Vivaldi|org\.chromium\.Chromium)[\w.]*\.app\."#, options: [.regularExpression, .caseInsensitive]) != nil { return true }
        let types = info?["CFBundleURLTypes"] as? [[String: Any]] ?? []
        return types.contains { ($0["CFBundleURLSchemes"] as? [String] ?? []).contains { ["http", "https"].contains($0.lowercased()) } }
    }

    /// The process and everything it has started.
    public static func family(of pid: pid_t) -> [pid_t] {
        var out = [pid], i = 0
        while i < out.count, out.count < 200 {
            var kids = [pid_t](repeating: 0, count: 256)
            let n = Int(proc_listchildpids(out[i], &kids, Int32(kids.count * MemoryLayout<pid_t>.size)))
            if n > 0 { out += kids.prefix(min(n, kids.count)).filter { $0 > 0 && !out.contains($0) } }
            i += 1
        }
        return out
    }

    static func audio(pid: pid_t, _ what: AudioObjectPropertySelector) -> Bool {
        guard #available(macOS 14.4, *) else { return true }
        var id = AudioObjectID(kAudioObjectUnknown), who = pid, size = UInt32(MemoryLayout<AudioObjectID>.size)
        var find = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyTranslatePIDToProcessObject, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &find, UInt32(MemoryLayout<pid_t>.size), &who, &size, &id) == noErr else { return true }
        guard id != kAudioObjectUnknown else { return false } // it has never had anything to do with sound
        var on: UInt32 = 0, running = AudioObjectPropertyAddress(mSelector: what, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        size = UInt32(MemoryLayout<UInt32>.size)
        return AudioObjectGetPropertyData(id, &running, 0, nil, &size, &on) != noErr || on != 0
    }

    /// Does one of them ask macOS not to fall asleep? Calls, films, screen recordings and large downloads do.
    static func awake(among pids: Set<pid_t>) -> Bool {
        var got: Unmanaged<CFDictionary>?
        guard IOPMCopyAssertionsByProcess(&got) == kIOReturnSuccess, let all = got?.takeRetainedValue() as? [NSNumber: [[String: Any]]] else { return true }
        return all.contains { pid, list in pids.contains(pid.int32Value) && list.contains { ($0["AssertLevel"] as? Int ?? 0) > 0 } }
    }

    /// A file that is still being downloaded, by its name.
    public static func isPart(_ path: String) -> Bool { path.range(of: #"\.(?:download|crdownload|part|partial|opdownload|aria2|!ut)(?:/|$)"#, options: [.regularExpression, .caseInsensitive]) != nil }

    public static func openFiles(of pid: pid_t) -> [String] {
        let size = proc_pidinfo(pid, PROC_PIDLISTFDS, 0, nil, 0)
        guard size > 0 else { return [] }
        var fds = [proc_fdinfo](repeating: proc_fdinfo(), count: Int(size) / MemoryLayout<proc_fdinfo>.stride)
        let got = proc_pidinfo(pid, PROC_PIDLISTFDS, 0, &fds, size)
        return fds.prefix(max(0, Int(got)) / MemoryLayout<proc_fdinfo>.stride).filter { $0.proc_fdtype == UInt32(PROX_FDTYPE_VNODE) }.compactMap { fd in
            var info = vnode_fdinfowithpath()
            guard proc_pidfdinfo(pid, fd.proc_fd, PROC_PIDFDVNODEPATHINFO, &info, Int32(MemoryLayout<vnode_fdinfowithpath>.size)) > 0 else { return nil }
            return withUnsafePointer(to: &info.pvip.vip_path) { $0.withMemoryRebound(to: CChar.self, capacity: Int(MAXPATHLEN)) { String(cString: $0) } }
        }
    }
}
