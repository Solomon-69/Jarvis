// What each permission's demo does and when: its steps in words, where the pointer goes, and what it presses. Seconds from the start.
// The screens are macOS 27.3.1's (founder's screenshots, and Jarvis's own walk through each page, 2026-12-25); the drawing is in
// OnboardingPermissionDemo. Screen Recording, Accessibility and Full Disk Access have a + that opens a window for choosing an app;
// Microphone and Automation have none: macOS asks.
import SwiftUI

struct PermissionScript {
    /// The demos play this much faster than the seconds written here.
    static let speed = 1.25

    let period: Double
    /// When each step begins and what it says. The last one is the result.
    let steps: [(at: Double, words: LocalizedStringKey)]
    let path: [(Double, CGPoint)]
    let clicks: [(Double, CGPoint)]

    func step(_ t: Double) -> Int { steps.lastIndex { t >= $0.at } ?? 0 }
    var done: Double { steps.last?.at ?? 0 }
    /// 0 to 1 and back while step `n` is on, for the dialog that belongs to it.
    func shown(_ n: Int, _ t: Double) -> Double {
        let from = steps[n].at, to = n + 1 < steps.count ? steps[n + 1].at : period
        return ramp(t, from, from + 0.25) * (1 - ramp(t, to - 0.3, to - 0.1))
    }

    /// Places in the drawing, 400 by 226.
    enum At {
        static let rest = CGPoint(x: 300, y: 196), aside = CGPoint(x: 352, y: 186), plus = CGPoint(x: 129, y: 125)
        static let fullDisk = CGPoint(x: 230, y: 99), override = CGPoint(x: 116, y: 190)
        static let allow = CGPoint(x: 140, y: 201), answer = CGPoint(x: 256, y: 174)
        /// The three taller lines of the Full Disk Access warnings.
        static func fileOk(_ row: Int) -> CGPoint { CGPoint(x: 325, y: 104 + 30 * CGFloat(row)) }
        static func ok(_ row: Int) -> CGPoint { CGPoint(x: 325, y: 98 + 18 * CGFloat(row)) }
    }

    /// When each of the five warnings is answered in the Accessibility demo.
    static let answered = [11.6, 12.2, 12.8, 13.4, 14.0]
    /// The same for the three of Full Disk Access.
    static let filesAnswered = [14.0, 14.9, 15.8]
    static let asking = ["Notes", "Calendar", "Reminders"], askedAt = [0.0, 2.7, 5.1]

    static func of(_ p: Permission) -> PermissionScript {
        switch p {
        case .screen: return screen
        case .accessibility: return accessibility
        case .microphone: return microphone
        case .files: return files
        case .apps: return apps
        }
    }

    private static let row = PermissionPickSheet.row, open = PermissionPickSheet.open

    private static let screen = PermissionScript(period: 14.5, steps: [
        (0, "Press + under the upper list"), (3, "Pick Jarvis, then press Open"), (7.5, "Use Touch ID if your Mac asks"),
        (10.1, "Done. If macOS asks, press Quit & Reopen"),
    ], path: [(0, At.rest), (0.8, At.rest), (2.1, At.plus), (2.8, At.plus), (4.6, row), (5.5, row), (6.5, open), (7.2, open),
              (8.3, At.aside), (10.1, At.aside), (11.3, At.rest)],
       clicks: [(2.5, At.plus), (5.1, row), (7, open)])

    private static let accessibility = PermissionScript(period: 22.5, steps: [
        (0, "Press + under the list"), (3, "Pick Jarvis, then press Open"), (7.5, "Press Override System Protections"),
        (10.4, "A normal warning. Press OK on each line"), (14.5, "Then press Allow at the bottom"), (16.2, "Use Touch ID or your password"),
        (18.8, "Done. Jarvis can use your Mac"),
    ], path: [(0, At.rest), (0.8, At.rest), (2.1, At.plus), (2.8, At.plus), (4.6, row), (5.5, row), (6.5, open), (7.2, open),
              (9.2, At.override), (10.1, At.override), (11.3, At.ok(0)), (11.7, At.ok(0)), (12.1, At.ok(1)), (12.3, At.ok(1)),
              (12.7, At.ok(2)), (12.9, At.ok(2)), (13.3, At.ok(3)), (13.5, At.ok(3)), (13.9, At.ok(4)), (14.3, At.ok(4)),
              (15.2, At.allow), (15.8, At.allow), (16.9, At.aside), (18.8, At.aside), (20, At.rest)],
       clicks: [(2.5, At.plus), (5.1, row), (7, open), (9.7, At.override)] + answered.enumerated().map { ($1, At.ok($0)) } + [(15.5, At.allow)])

    private static let microphone = PermissionScript(period: 7.5, steps: [
        (0, "Press Allow when your Mac asks"), (3.2, "Done. Jarvis can hear you"),
    ], path: [(0, At.rest), (0.9, At.rest), (2.1, At.answer), (2.9, At.answer), (4.2, At.rest)], clicks: [(2.5, At.answer)])

    private static let files = PermissionScript(period: 25, steps: [
        (0, "Open Full Disk Access"), (2.8, "Press + under the list"), (5.6, "Pick Jarvis, then press Open"),
        (10.1, "Press Bypass System Protections"), (12.9, "A normal warning. Press OK on each line"), (16.4, "Then press Turn On Full Disk Access"),
        (18.2, "Use Touch ID or your password"), (20.8, "Done. Jarvis can find your files"),
    ], path: [(0, At.rest), (0.7, At.rest), (1.9, At.fullDisk), (2.6, At.fullDisk), (4.4, At.plus), (5.3, At.plus), (7.1, row), (8, row),
              (9.1, open), (9.9, open), (11.7, At.override), (12.6, At.override), (13.7, At.fileOk(0)), (14.2, At.fileOk(0)),
              (14.6, At.fileOk(1)), (15.1, At.fileOk(1)), (15.5, At.fileOk(2)), (16, At.fileOk(2)), (17, At.allow), (17.8, At.allow),
              (18.9, At.aside), (20.8, At.aside), (22, At.rest)],
       clicks: [(2.3, At.fullDisk), (4.9, At.plus), (7.6, row), (9.6, open), (12.2, At.override)]
           + filesAnswered.enumerated().map { ($1, At.fileOk($0)) } + [(17.4, At.allow)])

    private static let apps = PermissionScript(period: 11.5, steps: [
        (0, "Press Allow for each app"), (7.6, "Done. Jarvis can work inside your apps"),
    ], path: [(0, At.rest), (0.7, At.rest), (1.8, At.answer), (7.2, At.answer), (8.6, At.rest)],
       clicks: [(2.2, At.answer), (4.6, At.answer), (7, At.answer)])
}
