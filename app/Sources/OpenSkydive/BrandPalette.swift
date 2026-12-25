// Every colour of the brand in one place: sky blue, each step with the lightness of the original project's warm one
// (OKLCH, same lightness, hue turned to blue). Meaning colours (green for done, red for errors, orange for warnings)
// and other companies' marks are not brand colours and stay where they are used.
import Foundation

enum BrandPalette {
    /// Main actions, step numbers, progress, the "New" tag.
    static let accent: UInt32 = 0x00a8fe
    /// The moving number wave behind the onboarding, dark to light (OnboardingBackdrop).
    static let ramp: [UInt32] = [0x0092f3, 0x00a8fe, 0x9dddff, 0xe9f8ff]

    // The mark (BrandRing.swift): the canopy from its crown to its hem, and the lines to the pointer.
    static let crown: UInt32 = 0xfcfcfc
    static let canopyLight: UInt32 = 0x9dddff
    static let canopy: UInt32 = 0x39b6ff
    static let hem: UInt32 = 0x0092f3
    static let hemDeep: UInt32 = 0x0070d8
    static let ink: UInt32 = 0x131312
}
