// Every colour of the brand in one place: navy blue, each with a light side so that it stands out on dark and
// on light backgrounds, and beside it the orange it becomes while Claude works the Mac (BrandTheme; #D97757 is the
// orange of Claude's own mark). Meaning colours (green for done, red for errors, orange for warnings) and other companies' marks are not
// brand colours and stay where they are used.
import AppKit

enum BrandPalette {
    /// Main actions, step numbers, progress, the "New" tag.
    /// Navy on light windows; on dark ones a step lighter, or it would sink into them.
    static var accent: UInt32 { BrandTheme.pick(isDark ? 0x3560d8 : 0x1d3a94, 0xd97757, isDark ? 0x6e6e76 : 0x1c1c1f) }
    private static var isDark: Bool { NSApp?.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua }
    /// The moving number wave behind the onboarding, dark to light (OnboardingBackdrop).
    static var ramp: [UInt32] { BrandTheme.shared.guest == .codex ? [0x101012, 0x2a2a2e, 0xa6a6ad, 0xf2f2f4] : BrandTheme.shared.isClaude ? [0xbd5b3c, 0xd97757, 0xf4c3ab, 0xfdf1ea] : [0x12276e, 0x2348b4, 0x9db8f7, 0xe9f0ff] }

    // The mark (BrandRing.swift), from its lit side to its deep side.
    static let blueMark = Mark(tip: 0xa9c3ff, sky: 0x3c68dc, azure: 0x2149b8, tail: 0x17348c, shadow: 0x040c2c)
    static let orangeMark = Mark(tip: 0xffd3bd, sky: 0xe88a68, azure: 0xd97757, tail: 0xc6552f, shadow: 0x431a08)
    static let blackMark = Mark(tip: 0xc9c9d0, sky: 0x4a4a52, azure: 0x26262b, tail: 0x0e0e11, shadow: 0x000000)
    /// The pointers of parts that run at the same time (SecondPointers): apart from each other and from the two above.
    static let parts = [
        Mark(tip: 0xb8f5d3, sky: 0x35c47e, azure: 0x1fa566, tail: 0x12784a, shadow: 0x04281a),
        Mark(tip: 0xffc6e4, sky: 0xee5fae, azure: 0xd83f94, tail: 0xa32a6e, shadow: 0x360a23),
        Mark(tip: 0xfff0b0, sky: 0xf5c431, azure: 0xdfa912, tail: 0xa87c08, shadow: 0x382903),
        Mark(tip: 0xdccbff, sky: 0x9a6cf0, azure: 0x7d4bdc, tail: 0x5a31aa, shadow: 0x1c0c3c),
        Mark(tip: 0xd2f8ff, sky: 0x5cdcf2, azure: 0x33c0da, tail: 0x1b8499, shadow: 0x03272b),
    ]
    static var mark: Mark { BrandTheme.shared.guest == .codex ? blackMark : BrandTheme.shared.isClaude ? orangeMark : blueMark }
    static var sky: UInt32 { mark.sky }
    static var azure: UInt32 { mark.azure }

    struct Mark { let tip, sky, azure, tail, shadow: UInt32 }
}
