// The output card: what the run is doing or how it ended, as wide as the command bar. It floats on its own
// (OutputFloat), under the agent's cursor wherever the run acts, not under the bar.
// A capsule while closed, the whole transcript once opened (OutputFloat grows its panel downward).
// Once the run is over a glass close disc splits off the card's end and the two melt back together on
// close: Mars CRM's search capsule and its close disc (`MarsExpandingSearchField`), at the bar's width.
import AppKit
import SwiftUI

private struct LaidOut: Equatable { let text: String, height: CGFloat }

struct OutputCard: View {
    @ObservedObject var model: HUDModel
    @ObservedObject var settings: AppSettings
    /// The closed card's laid-out height for the text it shows: OutputFloat sizes its panel by it, since
    /// `closedHeight` only estimates the wrap (CJK text wraps onto more lines than AppKit measures).
    var onClosedHeight: (String, CGFloat) -> Void = { _, _ in }

    @Namespace private var glass
    /// How far the card's end has pulled off the close disc: 0 over it, 1 apart by the gap.
    @State private var apart: CGFloat = 0
    /// True from the close press until the output goes: the disc is being swallowed.
    @State private var closing = false
    /// The pointer is on it: only then is there a cross to close it.
    @State private var pointed = false
    @State private var overCross = false
    /// When the closed card's text started to type in (TypewriterText); reset by each new text.
    @State private var revealStart = Date()

    /// The close disc: the Settings gear's Pill disc, `gap` apart from the card, which is a Pill capsule
    /// while closed. Card and disc together keep the bar's width.
    static let disc = Pill.height
    static let gap = Pill.gap
    static let width = Pill.width
    /// The most it is wide on the orb.
    static let hung: CGFloat = 380
    /// `MarsExpandingSearchField`: the end pulls off the disc on the island spring and swallows it on a
    /// critically damped one; the output goes `fuse` after the press, once the two are one body.
    static let split = Animation.spring(duration: 0.5, bounce: 0.28)
    static let join = Animation.spring(duration: 0.32, bounce: 0).delay(0.02)
    static let fuse: Double = 0.3
    /// The open transcript's most height; OutputFloat sizes its panel from it.
    static let transcriptHeight: CGFloat = 230
    /// Above and below the closed text, so one line sits centred in a Pill-high capsule.
    static let textInset: CGFloat = 11
    /// Beside the text: it stays clear of the round corners.
    static let side: CGFloat = 20
    /// The answer is only its words, white on black.
    static let words = Font.system(size: 14.5, weight: .medium)
    /// One line of it: lower than the bar's own rows.
    static let line: CGFloat = 40
    /// The closed card's height for `text`: one Pill row, plus a line for each line it wraps onto. The text's
    /// width leaves room for the close disc and the insets.
    static func closedHeight(_ text: String) -> CGFloat {
        let width = AppSettings.shared.blob ? hung - 2 * side : Self.width - disc - gap - 2 * Pill.inset 
        let font = NSFont.systemFont(ofSize: 14.5, weight: .medium)
        let rect = (text as NSString).boundingRect(with: NSSize(width: width, height: .greatestFiniteMagnitude),
                                                   options: [.usesLineFragmentOrigin, .usesFontLeading],
                                                   attributes: [.font: font])
        return max(line, ceil(rect.height) + 2 * textInset)
    }
    /// Without a glass container (before macOS 26) the disc under the card would stack a second material.
    static var morphs: Bool {
        if #available(macOS 26.0, *) { return true }
        return false
    }

    /// A finished, failed or queued run has an output to close; a running one does not.
    private var closable: Bool { pointed && model.phase != .running && model.phase != .idle }
    private var reduceMotion: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

    /// "Choose", "Allow" or "Turn on" stands behind the text.
    private var offersButton: Bool { !model.outputOpen && (model.offersModel || model.offersPermissions || model.offersBrowser != nil || model.offersShow) }

    /// The transcript, or the activity line alone when nothing was noted (a voice error never starts a run).
    private var lines: [String] { model.transcript.isEmpty ? [model.activity] : model.transcript }

    /// The disc stays mounted under the card's trailing end; the card pulls away from it on `apart`, so
    /// the container draws the liquid neck sideways between them (liquid-morph: never `if closable`).
    @ViewBuilder var body: some View { if settings.blob { hanging } else { splitting } }

    /// On the orb: only the words, and a small cross in the corner while the pointer is on it.
    private var hanging: some View {
        card.overlay(alignment: .topTrailing) {
            // Half outside the corner, where neither words nor a button ever stand: it lay on "Choose" and on the ends of the lines.
            if closable || (overCross && model.phase != .running && model.phase != .idle) {
                Button { overCross = false; model.dismissOutput() } label: {
                    Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).frame(width: 22, height: 22)
                        .background(Circle().fill(Color(white: 0.28))).contentShape(Circle())
                }.buttonStyle(.plain).offset(x: 9, y: -9).onHover { overCross = $0 }.help("Close the output").transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.12), value: closable)
        .focusEffectDisabled() // a press on a button put a blue frame round the text
        .underOrb(.answer)
        .frame(maxWidth: Self.hung)
        .environment(\.colorScheme, .dark)
        .onHover { pointed = $0 }
        .onAppear { revealStart = Date() }
        .onChange(of: model.words) { revealStart = Date() }
    }

    private var splitting: some View {
        GlassMorph(spacing: Self.gap) {
            ZStack(alignment: .topTrailing) {
                closeDisc
                card.padding(.trailing, (Self.disc + Self.gap) * apart)
            }
        }
        // The container draws its glass in its own colour scheme: without this it follows a light system
        // appearance, so the card came out lighter than the bar and its text turned black.
        .environment(\.colorScheme, .dark)
        .frame(maxWidth: Self.width, alignment: .leading)
        .onHover { if !closing { pointed = $0 } }
        .onAppear { revealStart = Date(); if closable { split() } }
        .onChange(of: closable) { _, now in
            if now { split() } else if !closing { withAnimation(reduceMotion ? nil : Self.join) { apart = 0 } }
        }
        .onChange(of: model.words) { revealStart = Date() }
    }

    /// A click on the text opens or closes the transcript. It is a Button: the panel moves by its
    /// background, which swallows plain tap gestures.
    private var card: some View {
        // Closed it is a Pill capsule as wide as its line (at most the bar's width, then the text wraps onto
        // more lines and the card grows down); open, the transcript hangs under a one-line header at the full width.
        let shape = RoundedRectangle(cornerRadius: Self.line / 2, style: .continuous)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: Pill.spacing) {
                Button { withAnimation(.easeOut(duration: 0.18)) { model.outputOpen.toggle() } } label: {
                    HStack(alignment: .firstTextBaseline, spacing: Pill.spacing) {
                        Group {
                            if model.outputOpen {
                                Text(String(ui: "Output")).lineLimit(1)
                            } else {
                                TypewriterText(text: model.words, start: revealStart)
                                    .fixedSize(horizontal: false, vertical: true)
                                    // With the words, not the height alone: a new answer of equally many lines changes no height, and its box
                                    // then kept the estimate, which knows nothing of the arrow (four lines in a box for three, 29 Dec 2026).
                                    .onGeometryChange(for: LaidOut.self) { [words = model.words] in LaidOut(text: words, height: $0.size.height) } action: { l in
                                        onClosedHeight(l.text, max(Self.line, ceil(l.height) + 2 * Self.textInset))
                                    }
                            }
                        }
                        // Running: light sweeps across the text, left to right (the rainbow is for listening only).
                        .shimmer(model.phase == .running && model.aside == nil && !model.outputOpen)
                        if model.outputOpen { Spacer(minLength: 0) }
                    }
                    .padding(.vertical, Self.textInset)
                    .frame(minHeight: Self.line)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .help(model.outputOpen ? "Collapse the output" : "Expand the output")
                if model.offersModel && !model.outputOpen { chooseModel }
                if model.offersPermissions && !model.outputOpen { allow }
                if let id = model.offersBrowser, !model.outputOpen { turnOn(id) }
                if model.offersShow && !model.outputOpen { showWork }
                if model.phase == .running {
                    PillChevron(open: model.outputOpen).foregroundStyle(.secondary)
                }
            }
            if model.outputOpen { transcript.padding(.bottom, Pill.inset) }
        }
        .font(Self.words)
        .padding(.leading, settings.blob ? Self.side : Pill.inset).padding(.trailing, settings.blob ? (offersButton ? 8 : Self.side) : Pill.inset)
        .frame(maxWidth: model.outputOpen ? .infinity : nil, alignment: .leading)
        .background(shape.fill(Color.black.opacity(0.92)))
        .foregroundStyle(.white)
        .glassID("card", in: glass)
    }

    /// No brain is connected: one press opens Settings > Model.
    private var chooseModel: some View {
        Button { model.openModels?() } label: {
            Text("Choose").font(.system(size: 13, weight: .semibold)).lineLimit(1)
                .padding(.horizontal, 12).padding(.vertical, 5)
                .background(Capsule().fill(Color.white.opacity(0.18)))
        }
        .buttonStyle(.plain)
        .fixedSize()
        .help("Open Settings > Model")
    }

    /// A run refused for missing approvals: one press opens the permissions page again.
    private var allow: some View {
        Button { model.openPermissions?() } label: {
            Text("Allow").font(.system(size: 13, weight: .semibold)).lineLimit(1)
                .padding(.horizontal, 12).padding(.vertical, 5)
                .background(Capsule().fill(Color.white.opacity(0.18)))
        }
        .buttonStyle(.plain)
        .fixedSize()
        .help("Open the permissions page")
    }

    /// A task was done out of sight: one press brings its windows up, laid out.
    private var showWork: some View {
        Button { model.showWork() } label: {
            Text("Show me").font(.system(size: 13, weight: .semibold)).lineLimit(1)
                .padding(.horizontal, 12).padding(.vertical, 5)
                .background(Capsule().fill(Color.white.opacity(0.18)))
        }
        .buttonStyle(.plain)
        .fixedSize()
        .help("Show the windows of this task")
    }

    /// A task refused in a browser that is off (issue #65): one press asks to confirm, then turns that browser on.
    /// Never on by itself; the user runs the task again afterwards.
    private func turnOn(_ id: String) -> some View {
        let name = BrowserControl.names[id] ?? id
        return Button { BrowserControl.confirmAndEnable(id, name: name) { if $0 { model.offersBrowser = nil } } } label: {
            Text("Turn On \(name)…").font(.system(size: 13, weight: .semibold)).lineLimit(1)
                .padding(.horizontal, 12).padding(.vertical, 5)
                .background(Capsule().fill(Color.white.opacity(0.18)))
        }
        .buttonStyle(.plain)
        .fixedSize()
        .help(String(ui: "Let Jarvis click and type in \(name). You can turn it off in Settings › Browsers."))
    }

    private var transcript: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(Array(lines.enumerated()), id: \.offset) { i, line in
                        Text(line).font(.system(size: 12)).textSelection(.enabled)
                            .frame(maxWidth: .infinity, alignment: .leading).id(i)
                    }
                }
            }
            .frame(maxHeight: Self.transcriptHeight)
            .onChange(of: model.transcript.count) { proxy.scrollTo(model.transcript.count - 1, anchor: .bottom) }
            .onChange(of: model.transcript.last) { proxy.scrollTo(model.transcript.count - 1, anchor: .bottom) }
        }
    }

    /// The cross, 0–1: it grows in as the disc leaves the card and goes at once on the close press.
    private var glyph: CGFloat { closing || !closable ? 0 : min(1, max(0, (apart - 0.3) / 0.5)) }

    private var closeDisc: some View {
        Button(action: close) {
            Image(systemName: "xmark")
                .scaleEffect(0.5 + 0.5 * glyph)
                .opacity(glyph)
                .animation(closing ? .easeOut(duration: 0.12) : nil, value: closing)
                .pillDisc()
                .glassID("close", in: glass)
        }
        .buttonStyle(.plain)
        .opacity(Self.morphs ? 1 : apart)
        .allowsHitTesting(closable && !closing)
        .accessibilityHidden(!closable)
        .help("Close the output")
    }

    private func split() {
        withAnimation(reduceMotion ? nil : Self.split) { apart = 1 }
    }

    /// The disc melts back into the card; once they are one body the output goes and the bar is idle.
    private func close() {
        guard closable, !closing else { return }
        closing = true
        withAnimation(reduceMotion ? nil : Self.join) { apart = 0 }
        DispatchQueue.main.asyncAfter(deadline: .now() + (reduceMotion ? 0 : Self.fuse)) {
            withAnimation(.easeOut(duration: 0.18)) { model.dismissOutput() }
            closing = false
        }
    }
}
