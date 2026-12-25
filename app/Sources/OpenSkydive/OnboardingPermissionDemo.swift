// The permissions page's demo: for each permission, the windows macOS 27.3 shows and what to press in them, with a line below that
// names each step. When and where is in PermissionScript; the dialogs are in OnboardingPermissionSheets.
import SwiftUI

struct PermissionDemo: View {
    let t: Double
    let permission: Permission
    static let size = CGSize(width: 400, height: 269)
    private static let window = CGRect(x: 0, y: 0, width: 400, height: 226)
    private static let caption = CGRect(x: 0, y: 235, width: 400, height: 34)
    private var script: PermissionScript { .of(permission) }
    private typealias At = PermissionScript.At

    var body: some View {
        DemoStage(size: Self.size) {
            stage
            ClickRipple(t: t, clicks: script.clicks)
            DemoPointer(kind: .you, at: track(t, script.path))
            StepLine(steps: script.steps.map(\.words), at: script.step(t), size: Self.caption.size)
                .position(x: Self.caption.midX, y: Self.caption.midY)
        }
    }

    @ViewBuilder private var stage: some View {
        let s = script
        switch permission {
        case .screen:
            settings(dim: s.shown(1, t) + s.shown(2, t)) {
                PrivacyList(title: "Screen & System Audio Recording", added: added, glow: glow, lower: "System Audio Recording Only", lit: s.step(t) == 0, t: t)
            }
            sheet(PermissionPickSheet(chosen: t > 5.1, pressed: t > 7), shown: s.shown(1, t))
            sheet(PermissionConfirmSheet(pressed: ramp(t, 9, 9.3)), shown: s.shown(2, t))
        case .accessibility:
            let review = ramp(t, 10.4, 10.65) * (1 - ramp(t, 18.4, 18.6))
            settings(dim: s.shown(1, t) + s.shown(2, t) + review) {
                PrivacyList(title: "System & App Protection Override", added: added, glow: glow, switches: false, lit: s.step(t) == 0, t: t)
            }
            sheet(PermissionPickSheet(chosen: t > 5.1, pressed: t > 7), shown: s.shown(1, t))
            sheet(PermissionScopeSheet(files: false, pressed: t > 9.7), shown: s.shown(2, t))
            sheet(PermissionReviewSheet(files: false, answered: PermissionScript.answered.filter { t > $0 }.count, pressed: t > 15.5), shown: review)
            sheet(PermissionConfirmSheet(pressed: ramp(t, 17.7, 18)), shown: s.shown(5, t))
        case .files:
            let review = ramp(t, 12.9, 13.15) * (1 - ramp(t, 20.4, 20.6))
            settings(dim: s.shown(2, t) + s.shown(3, t) + review) {
                if t < 2.7 { PrivacyPage(pressed: t > 2.3) }
                else { PrivacyList(title: "Full Disk Access", added: added, glow: glow, lit: s.step(t) == 1, t: t) }
            }
            sheet(PermissionPickSheet(chosen: t > 7.6, pressed: t > 9.6), shown: s.shown(2, t))
            sheet(PermissionScopeSheet(files: true, pressed: t > 12.2), shown: s.shown(3, t))
            sheet(PermissionReviewSheet(files: true, answered: PermissionScript.filesAnswered.filter { t > $0 }.count, pressed: t > 17.4), shown: review)
            sheet(PermissionConfirmSheet(pressed: ramp(t, 19.8, 20.1)), shown: s.shown(6, t))
        case .microphone:
            desktop(done: ramp(t, 3.2, 3.5) * leaving, symbol: "mic.fill", words: "Jarvis can hear you")
            sheet(PermissionAlert(app: nil, pressed: t > 2.5), shown: s.shown(0, t))
        case .apps:
            desktop(done: ramp(t, 7.6, 7.9) * leaving, symbol: "square.grid.2x2.fill", words: "Notes, Calendar, Reminders and a few more")
            ForEach(Array(PermissionScript.asking.enumerated()), id: \.offset) { n, app in
                let from = PermissionScript.askedAt[n], pressed = script.clicks[n].0
                sheet(PermissionAlert(app: app, pressed: t > pressed), shown: ramp(t, from, from + 0.25) * (1 - ramp(t, pressed + 0.15, pressed + 0.35)))
            }
        }
    }

    private var leaving: Double { 1 - ramp(t, script.period - 0.6, script.period - 0.2) }
    /// Jarvis's row in the list, and the light on it while it is new.
    private var added: Double { ramp(t, script.done, script.done + 0.3) * leaving }
    private var glow: Double { 1 - ramp(t, script.done + 1.9, script.done + 2.9) }

    private func settings(dim: Double, @ViewBuilder _ pane: () -> some View) -> some View {
        DemoWindow(title: "", frame: Self.window) {
            HStack(spacing: 0) { PrivacySidebar(); pane() }
                .overlay(Color.black.opacity(0.22 * min(1, dim)))
        }
    }

    /// Where a question from macOS appears: over whatever is on screen. Afterwards, what it was for.
    private func desktop(done: Double, symbol: String, words: LocalizedStringKey) -> some View {
        ZStack {
            LinearGradient(colors: [Color(hex: 0x2b5fae), Color(hex: 0x16305c)], startPoint: .topLeading, endPoint: .bottomTrailing)
            VStack(spacing: 10) {
                Image(systemName: symbol).font(.system(size: 34, weight: .medium)).frame(width: 74, height: 74).background(Circle().fill(.white.opacity(0.16)))
                Label(words, systemImage: "checkmark.circle.fill").font(.system(size: 14, weight: .semibold))
            }
            .foregroundStyle(.white).opacity(done).scaleEffect(0.94 + 0.06 * done)
        }
        .frame(width: Self.window.width, height: Self.window.height)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color.white.opacity(0.14)))
        .position(x: Self.window.midX, y: Self.window.midY)
    }

    /// A dialog drops in from the top of the window, as a sheet does.
    private func sheet(_ content: some View, shown: Double) -> some View {
        content
            .opacity(shown)
            .offset(y: -14 * (1 - shown))
            .position(x: Self.window.midX, y: Self.window.midY + 4)
    }
}

/// What to do now, with its number and how far along it is.
private struct StepLine: View {
    let steps: [LocalizedStringKey]
    let at: Int
    let size: CGSize

    var body: some View {
        HStack(spacing: 9) {
            ZStack {
                Circle().fill(Onb.accent)
                if at == steps.count - 1 { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)) }
                else { Text(verbatim: "\(at + 1)").font(.system(size: 11, weight: .bold)) }
            }
            .foregroundStyle(.white).frame(width: 20, height: 20)
            Text(steps[at]).font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.92)).lineLimit(1).minimumScaleFactor(0.75)
            Spacer(minLength: 6)
            HStack(spacing: 4) {
                ForEach(steps.indices, id: \.self) { n in
                    Capsule().fill(n <= at ? Onb.accent : Color.white.opacity(0.2)).frame(width: n == at ? 14 : 6, height: 5)
                }
            }
        }
        .padding(.horizontal, 10)
        .frame(width: size.width, height: size.height)
        .background(RoundedRectangle(cornerRadius: 12).fill(Color(white: 0.13)))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.white.opacity(0.14)))
    }
}
