// Every colour of the brand in one place: navy blue, each with a light side so that it stands out on dark and
// on light backgrounds, and beside it the orange it becomes while Claude works the Mac (BrandTheme; #D97757 is the
// orange of Claude's own mark). Meaning colours (green for done, red for errors, orange for warnings) and other companies' marks are not
// brand colours and stay where they are used.
import AppKit

enum BrandPalette {
    /// Main actions, step numbers, progress, the "New" tag.
    /// Navy on light windows; on dark ones a step lighter, or it would sink into them.
    static var accent: UInt32 { BrandTheme.pick(isDark ? 0x3560d8 : 0x1d3a94, 0xd97757) }
    private static var isDark: Bool { NSApp?.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua }
    /// The moving number wave behind the onboarding, dark to light (OnboardingBackdrop).
    static var ramp: [UInt32] { BrandTheme.shared.isClaude ? [0xbd5b3c, 0xd97757, 0xf4c3ab, 0xfdf1ea] : [0x12276e, 0x2348b4, 0x9db8f7, 0xe9f0ff] }

    // The mark (BrandRing.swift), from its lit side to its deep side.
    static let blueMark = Mark(tip: 0xa9c3ff, sky: 0x3c68dc, azure: 0x2149b8, tail: 0x17348c, shadow: 0x040c2c)
    static let orangeMark = Mark(tip: 0xffd3bd, sky: 0xe88a68, azure: 0xd97757, tail: 0xc6552f, shadow: 0x431a08)
    static var mark: Mark { BrandTheme.shared.isClaude ? orangeMark : blueMark }
    static var sky: UInt32 { mark.sky }
    static var azure: UInt32 { mark.azure }

    struct Mark { let tip, sky, azure, tail, shadow: UInt32 }
}
