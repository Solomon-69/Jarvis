// What macOS 27.3 asks before Jarvis may use the Mac, and its question for the microphone and for each app.
import SwiftUI

/// "Choose Apps for Jarvis to Control": everything, or only some apps.
struct PermissionScopeSheet: View {
    let pressed: Bool
    var body: some View {
        VStack(spacing: 7) {
            BrandBadge(size: 32).padding(.top, 14)
            Text("Choose Apps for “Jarvis” to Control").font(.system(size: 12, weight: .bold)).foregroundStyle(.black.opacity(0.85))
            Text("You can choose specific apps for this app to control instead.").font(.system(size: 9.5)).foregroundStyle(.black.opacity(0.6))
                .multilineTextAlignment(.center).padding(.horizontal, 30)
            Spacer(minLength: 0)
            Divider()
            HStack(spacing: 6) {
                SheetButton(title: "Override System Protections", pressed: pressed)
                    .overlay(Capsule().strokeBorder(Onb.accent, lineWidth: 1.5))
                Spacer(minLength: 0)
                SheetButton(title: "Cancel")
                SheetButton(title: "Choose Apps", main: true)
            }
            .padding(.horizontal, 10).padding(.bottom, 9).padding(.top, 1)
        }
        .modifier(SheetCard(size: CGSize(width: 354, height: 166)))
    }
}

private struct StopSign: View {
    var body: some View {
        Image(systemName: "exclamationmark.octagon.fill").font(.system(size: 24)).foregroundStyle(.white, Color(hex: 0xe0382b))
    }
}

/// The five things it will be able to do, each with an OK, then Allow.
struct PermissionReviewSheet: View {
    let answered: Int
    let pressed: Bool
    private static let lines: [LocalizedStringKey] = ["Read, Change, Delete, and Export All Your Data", "View Hidden and Recently Deleted Photos",
                                                      "View History and Browse As You on Websites", "Control Your Mac, Apps, and Settings", "Read and Monitor Everything"]
    var body: some View {
        VStack(spacing: 0) {
            StopSign().padding(.top, 9)
            Text("Your Mac will not be able to protect your data from “Jarvis”.").font(.system(size: 10.5, weight: .bold)).foregroundStyle(.black.opacity(0.85))
                .multilineTextAlignment(.center).lineLimit(2).frame(width: 220, height: 30).padding(.top, 2).padding(.bottom, 3)
            ForEach(Self.lines.indices, id: \.self) { n in
                HStack(spacing: 7) {
                    Image(systemName: n < answered ? "lock.open.fill" : "lock.fill").font(.system(size: 9)).foregroundStyle(n < answered ? Color(hex: 0xe0382b) : .black.opacity(0.4))
                        .frame(width: 13)
                    Text(Self.lines[n]).font(.system(size: 9, weight: .medium)).foregroundStyle(.black.opacity(0.75)).lineLimit(1).minimumScaleFactor(0.8)
                    Spacer(minLength: 0)
                    Text(n < answered ? "Undo" : "OK").font(.system(size: 8.5, weight: .semibold)).foregroundStyle(n < answered ? .black.opacity(0.35) : Color(hex: 0xe0382b))
                        .frame(width: 34, height: 14).background(Capsule().fill(Color.black.opacity(0.07)))
                }
                .padding(.horizontal, 12).frame(height: 18)
            }
            Spacer(minLength: 0)
            Divider()
            HStack {
                SheetButton(title: "Allow System & App Protection Override", main: answered == Self.lines.count, pressed: pressed)
                    .opacity(answered == Self.lines.count ? 1 : 0.5)
                Spacer(minLength: 0)
                SheetButton(title: "Cancel")
            }
            .padding(.horizontal, 10).frame(height: 30)
        }
        .modifier(SheetCard(size: CGSize(width: 324, height: 204)))
    }
}

/// The same for Full Disk Access, in short.
struct PermissionTurnOnSheet: View {
    let pressed: Bool
    var body: some View {
        VStack(spacing: 8) {
            StopSign().padding(.top, 16)
            Text("Your Mac will not be able to protect your data from “Jarvis”.").font(.system(size: 11.5, weight: .bold)).foregroundStyle(.black.opacity(0.85))
                .multilineTextAlignment(.center).lineLimit(2).frame(width: 230)
            ForEach([210, 170], id: \.self) { w in Capsule().fill(Color.black.opacity(0.12)).frame(width: CGFloat(w), height: 6) }
            Spacer(minLength: 0)
            Divider()
            HStack {
                SheetButton(title: "Turn On Full Disk Access", main: true, pressed: pressed)
                Spacer(minLength: 0)
                SheetButton(title: "Cancel")
            }
            .padding(.horizontal, 10).frame(height: 30).padding(.top, -8)
        }
        .modifier(SheetCard(size: CGSize(width: 324, height: 204)))
    }
}

/// The question macOS puts itself: for the microphone, or for one app's documents.
struct PermissionAlert: View {
    /// The app Jarvis wants to work in, by its English name; nil for the microphone.
    let app: String?
    let pressed: Bool
    private static let places = ["Notes": "/System/Applications/Notes.app", "Mail": "/System/Applications/Mail.app", "Calendar": "/System/Applications/Calendar.app"]
    private var name: String { app.flatMap { Self.places[$0] }.map { FileManager.default.displayName(atPath: $0).replacingOccurrences(of: ".app", with: "") } ?? "" }

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            BrandBadge(size: 36).overlay(alignment: .bottomTrailing) { badge.offset(x: 6, y: 4) }
            Group {
                if app == nil { Text("“Jarvis” would like to access the microphone.") } else { Text("“Jarvis” wants access to control “\(name)”.") }
            }
            .font(.system(size: 12, weight: .bold)).foregroundStyle(.black.opacity(0.88)).fixedSize(horizontal: false, vertical: true)
            Text(app == nil ? "Hears you. Speech becomes text on this Mac." : "Its documents and data, and actions in it.")
                .font(.system(size: 9.5)).foregroundStyle(.black.opacity(0.6)).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            HStack(spacing: 8) {
                SheetButton(title: "Don’t Allow", wide: true)
                SheetButton(title: "Allow", main: true, pressed: pressed, wide: true)
            }
        }
        .padding(14)
        .modifier(SheetCard(size: CGSize(width: 240, height: 158)))
    }

    @ViewBuilder private var badge: some View {
        if let app, let path = Self.places[app] {
            Image(nsImage: NSWorkspace.shared.icon(forFile: path)).resizable().frame(width: 20, height: 20)
        } else {
            Circle().fill(Color(hex: 0xff9500)).frame(width: 17, height: 17).overlay(Image(systemName: "mic.fill").font(.system(size: 9)).foregroundStyle(.white))
        }
    }
}
