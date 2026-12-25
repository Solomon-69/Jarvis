// The dialogs of the permissions demo, after macOS 27.3.1: choosing an app, Touch ID, what Accessibility asks (OnboardingPermissionAsks).
import SwiftUI

struct SheetCard: ViewModifier {
    let size: CGSize
    func body(content: Content) -> some View {
        content
            .frame(width: size.width, height: size.height)
            .background(Color(white: 0.985))
            .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 11, style: .continuous).strokeBorder(Color.black.opacity(0.14)))
            .shadow(color: .black.opacity(0.3), radius: 12, y: 5)
    }
}

struct SheetButton: View {
    let title: LocalizedStringKey
    var main = false
    var pressed = false
    var wide = false
    var body: some View {
        Text(title).font(.system(size: 10, weight: .medium)).foregroundStyle(main ? .white : .black.opacity(0.8)).lineLimit(1)
            .padding(.horizontal, 12).frame(maxWidth: wide ? .infinity : nil).frame(height: 20)
            .background(Capsule().fill(main ? Onb.accent : Color.black.opacity(0.08)))
            .brightness(pressed ? -0.15 : 0)
    }
}

/// Touch ID or the password, as macOS 27.3 draws it; `pressed` from 0 to 1 colours the fingerprint as it is read.
struct PermissionConfirmSheet: View {
    let pressed: Double
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: "touchid").font(.system(size: 24))
                .foregroundStyle(Color(white: 0.6).mix(Color(hex: 0xff3b5c), pressed))
                .frame(width: 34, height: 34).background(Circle().fill(.white)).overlay(Circle().strokeBorder(Color.black.opacity(0.08)))
                .overlay(alignment: .bottomTrailing) {
                    RoundedRectangle(cornerRadius: 5).fill(Onb.accent).frame(width: 16, height: 16)
                        .overlay(Image(systemName: "hand.raised.fill").font(.system(size: 9)).foregroundStyle(.white)).offset(x: 5, y: 2)
                }
            Text("Privacy & Security is trying to modify your system settings.").font(.system(size: 10.5, weight: .bold)).foregroundStyle(.black.opacity(0.85))
                .fixedSize(horizontal: false, vertical: true)
            Text("Touch ID or enter your password to allow this.").font(.system(size: 9.5)).foregroundStyle(.black.opacity(0.65))
                .fixedSize(horizontal: false, vertical: true)
            VStack(spacing: 4) {
                SheetButton(title: "Use Password…", wide: true)
                SheetButton(title: "Cancel", wide: true)
            }
            .padding(.top, 2)
        }
        .padding(.horizontal, 14)
        .modifier(SheetCard(size: CGSize(width: 186, height: 178)))
    }
}

/// The window for choosing an app: Applications at the left, Jarvis in the list, Open at the bottom right.
struct PermissionPickSheet: View {
    let chosen: Bool
    let pressed: Bool
    private static let size = CGSize(width: 330, height: 182), top: CGFloat = 26, line: CGFloat = 20
    /// Where the pointer goes, in the demo's points.
    static let row = CGPoint(x: 196, y: 103), open = CGPoint(x: 333, y: 191)

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 5) {
                Image(systemName: "chevron.left"); Image(systemName: "chevron.right").opacity(0.4)
                Spacer()
                Image(systemName: "folder.fill").foregroundStyle(Onb.accent)
                Text("Applications").fontWeight(.semibold)
                Image(systemName: "chevron.up.chevron.down").font(.system(size: 7))
                Spacer()
                Image(systemName: "magnifyingglass")
            }
            .font(.system(size: 10)).foregroundStyle(.black.opacity(0.7)).padding(.horizontal, 10).frame(height: Self.top)
            Divider()
            HStack(spacing: 0) { places; apps }.frame(maxHeight: .infinity)
            Divider()
            HStack(spacing: 7) {
                Spacer()
                SheetButton(title: "Cancel")
                SheetButton(title: "Open", main: chosen, pressed: pressed).opacity(chosen ? 1 : 0.5)
            }
            .padding(.horizontal, 10).frame(height: 32)
        }
        .modifier(SheetCard(size: Self.size))
    }

    private var places: some View {
        VStack(alignment: .leading, spacing: 2) {
            place("clock", "Recents")
            place("menubar.dock.rectangle", "Desktop")
            place("square.grid.3x3.fill", "Applications", on: true)
            place("doc", "Documents")
            place("arrow.down.circle", "Downloads")
            Spacer(minLength: 0)
        }
        .padding(6)
        .frame(width: 98)
        .background(Color(hex: 0xe9ecf2))
    }

    private func place(_ symbol: String, _ name: LocalizedStringKey, on: Bool = false) -> some View {
        HStack(spacing: 4) {
            Image(systemName: symbol).font(.system(size: 8)).foregroundStyle(Onb.accent).frame(width: 12)
            Text(name).font(.system(size: 9.5, weight: on ? .semibold : .regular)).foregroundStyle(.black.opacity(on ? 0.85 : 0.55)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .padding(.horizontal, 4).frame(maxWidth: .infinity, alignment: .leading).frame(height: 18)
        .background(RoundedRectangle(cornerRadius: 5).fill(Color.black.opacity(on ? 0.1 : 0)))
    }

    private var apps: some View {
        VStack(spacing: 0) {
            ForEach([70, 96, 0, 82, 60], id: \.self) { w in
                HStack(spacing: 7) {
                    if w == 0 {
                        BrandBadge(size: 15)
                        Text(verbatim: "Jarvis").font(.system(size: 11, weight: .semibold)).foregroundStyle(chosen ? .white : .black.opacity(0.85))
                    } else {
                        RoundedRectangle(cornerRadius: 4).fill(Color(hex: 0xb4bcc9)).frame(width: 14, height: 14)
                        Capsule().fill(Color.black.opacity(0.12)).frame(width: CGFloat(w), height: 6)
                    }
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 7).frame(height: Self.line)
                .background(RoundedRectangle(cornerRadius: 5).fill(w == 0 && chosen ? Onb.accent : .clear))
            }
            Spacer(minLength: 0)
        }
        .padding(6)
    }
}
