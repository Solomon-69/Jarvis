// Every colour of the brand in one place: sky blue, each step with the lightness of the original project's warm one
// (OKLCH, same lightness, hue turned to blue), and beside it the orange it becomes while Claude works the Mac (BrandTheme; #D97757 is the
// orange of Claude's own mark). Meaning colours (green for done, red for errors, orange for warnings) and other companies' marks are not
// brand colours and stay where they are used.
import Foundation

enum BrandPalette {
    /// Main actions, step numbers, progress, the "New" tag.
    static var accent: UInt32 { BrandTheme.pick(0x00a8fe, 0xd97757) }
    /// The moving number wave behind the onboarding, dark to light (OnboardingBackdrop).
    static var ramp: [UInt32] { BrandTheme.shared.isClaude ? [0xbd5b3c, 0xd97757, 0xf4c3ab, 0xfdf1ea] : [0x0092f3, 0x00a8fe, 0x9dddff, 0xe9f8ff] }

    // The mark (BrandRing.swift), from its lit side to its deep side.
    static let blueMark = Mark(tip: 0xa6e4ff, sky: 0x39b6ff, azure: 0x0a84ff, tail: 0x0f74ff, shadow: 0x03204a)
    static let orangeMark = Mark(tip: 0xffd3bd, sky: 0xe88a68, azure: 0xd97757, tail: 0xc6552f, shadow: 0x431a08)
    static var mark: Mark { BrandTheme.shared.isClaude ? orangeMark : blueMark }
    static var sky: UInt32 { mark.sky }
    static var azure: UInt32 { mark.azure }

    struct Mark { let tip, sky, azure, tail, shadow: UInt32 }
}
