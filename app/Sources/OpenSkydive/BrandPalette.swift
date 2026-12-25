// Every colour of the brand in one place: sky blue, each step with the lightness of the original project's warm one
// (OKLCH, same lightness, hue turned to blue). Meaning colours (green for done, red for errors, orange for warnings)
// and other companies' marks are not brand colours and stay where they are used.
import Foundation

enum BrandPalette {
    /// Main actions, step numbers, progress, the "New" tag.
    static let accent: UInt32 = 0x00a8fe
    /// The moving number wave behind the onboarding, dark to light (OnboardingBackdrop).
    static let ramp: [UInt32] = [0x0092f3, 0x00a8fe, 0x9dddff, 0xe9f8ff]

    // The mark (BrandRing.swift), from its lit side to its deep side.
    static let white: UInt32 = 0xf4fbff
    static let pale: UInt32 = 0x9dddff
    static let sky: UInt32 = 0x39b6ff
    static let azure: UInt32 = 0x0a84ff
    static let deep: UInt32 = 0x1a4fe0
    static let ink: UInt32 = 0x131312
}
