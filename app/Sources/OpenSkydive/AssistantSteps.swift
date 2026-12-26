// Connecting an AI, to be seen: the four steps with a tick each, a little film of the sign-in while it waits for one, and what helps when a
// step fails. The same in onboarding and in Settings › Model.
import SwiftUI

struct AssistantSteps: View {
    @ObservedObject var link: AssistantLink
    @State private var code = ""
    @State private var problem: String?
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(AssistantLink.shown, id: \.rawValue) { step in row(step) }
            if link.isNow(.signIn) { signIn.transition(.opacity.combined(with: .move(edge: .top))) }
            if let trouble = link.trouble { help(trouble).transition(.opacity) }
        }
        .animation(still ? .easeOut(duration: 0.1) : .spring(response: 0.36, dampingFraction: 0.86), value: link.state)
    }

    private func row(_ step: AssistantLink.Step) -> some View {
        let done = link.isDone(step), now = link.isNow(step), wrong = link.isWrong(step)
        return HStack(spacing: 10) {
            ZStack {
                if done { Image(systemName: "checkmark.circle.fill").foregroundStyle(OnbStatus.green).transition(.scale(scale: 0.4).combined(with: .opacity)) }
                else if wrong { Image(systemName: "exclamationmark.circle.fill").foregroundStyle(.orange) }
                else if now { ProgressView().controlSize(.small) }
                else { Image(systemName: "circle").foregroundStyle(.tertiary) }
            }
            .font(.system(size: 16, weight: .semibold)).frame(width: 20, height: 20)
            Text(verbatim: link.words(step)).font(.system(size: 13, weight: now || wrong ? .semibold : .regular))
                .foregroundStyle(done || now || wrong ? AnyShapeStyle(.primary) : AnyShapeStyle(.secondary)).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
        .accessibilityValue(done ? Text("Done") : now ? Text("In progress") : wrong ? Text("Failed") : Text("To do"))
    }

    private var signIn: some View {
        HStack(alignment: .top, spacing: 14) {
            SignInFilm(brand: link.assistant)
            VStack(alignment: .leading, spacing: 8) {
                Text("Sign in on the page that opened in your browser, then come back here.").font(.system(size: 12)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                if link.page != nil { Button("Open the sign-in page again") { link.openPage() }.controlSize(.small) }
                if link.wantsCode {
                    HStack(spacing: 6) {
                        TextField("Code from the page", text: $code).textFieldStyle(.roundedBorder).onSubmit(sendCode)
                        Button("Send", action: sendCode).controlSize(.small).disabled(code.isEmpty)
                    }
                }
            }
        }
        .padding(.leading, 30)
    }

    private func sendCode() { link.send(code: code); code = "" }

    private func help(_ trouble: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: trouble).font(.system(size: 12.5)).fixedSize(horizontal: false, vertical: true)
            // Only where a program would not work out of sight.
            if case .failed(let step, let why) = link.state, step == .install || step == .signIn, why == .install || why == .closed {
                Button("Use Terminal instead") { problem = link.assistant.useTerminal() }.buttonStyle(.plain).font(.system(size: 12)).underline().foregroundStyle(.secondary)
            }
            if let problem { Text(verbatim: problem).font(.system(size: 12)).foregroundStyle(.red) }
        }
        .padding(.leading, 30)
    }
}

/// What to do in the browser, in six seconds: the page opens, you sign in on it, it says so, and you are back at Jarvis.
struct SignInFilm: View {
    let brand: Assistant
    @Environment(\.accessibilityReduceMotion) private var still
    private static let length = 6.0

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: still)) { t in scene(still ? 2.4 : t.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: Self.length)) }
            .frame(width: 132, height: 88)
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(.primary.opacity(0.12)))
            .accessibilityLabel(Text("The page opens in your browser, you sign in, and you come back to Jarvis."))
    }

    /// 0 to 1 between two moments, eased.
    private func go(_ t: Double, _ a: Double, _ b: Double) -> Double { let x = min(1, max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x) }

    private func scene(_ t: Double) -> some View {
        let up = go(t, 0.2, 0.8) * (1 - go(t, 4.4, 5.0)), typed = go(t, 1.2, 2.2), pressed = go(t, 2.6, 2.75) * (1 - go(t, 2.75, 2.95)), ok = go(t, 3.1, 3.4), back = go(t, 4.7, 5.2) * (1 - go(t, 5.7, 6.0))
        return ZStack {
            Color.primary.opacity(0.06)
            VStack(spacing: 0) {
                HStack(spacing: 3) { ForEach(0..<3, id: \.self) { _ in Circle().fill(.primary.opacity(0.25)).frame(width: 4, height: 4) }; Capsule().fill(.primary.opacity(0.12)).frame(height: 6) }
                    .padding(5).background(.primary.opacity(0.06))
                ZStack {
                    VStack(spacing: 5) {
                        AssistantTile(assistant: brand, size: 18)
                        RoundedRectangle(cornerRadius: 2).fill(.primary.opacity(0.1)).frame(width: 66, height: 8)
                            .overlay(alignment: .leading) { RoundedRectangle(cornerRadius: 1).fill(.primary.opacity(0.4)).frame(width: 52 * typed, height: 3).padding(.leading, 4) }
                        Capsule().fill(Color(hex: BrandPalette.accent)).frame(width: 66, height: 9).scaleEffect(1 - 0.12 * pressed)
                    }
                    .opacity(1 - ok)
                    Image(systemName: "checkmark.circle.fill").font(.system(size: 24, weight: .semibold)).foregroundStyle(OnbStatus.green).scaleEffect(0.5 + 0.5 * ok).opacity(ok)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .background(.background).clipShape(RoundedRectangle(cornerRadius: 7)).shadow(color: .black.opacity(0.2), radius: 5, y: 2)
            .padding(.horizontal, 14).padding(.vertical, 8).offset(y: 96 * (1 - up))
            HStack(spacing: 6) { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)).foregroundStyle(OnbStatus.green); Text(verbatim: "Jarvis").font(.system(size: 11, weight: .semibold)) }
                .padding(.horizontal, 10).frame(height: 24).background(Capsule().fill(.background)).scaleEffect(0.8 + 0.2 * back).opacity(back)
        }
    }
}
