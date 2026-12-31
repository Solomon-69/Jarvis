import XCTest
@testable import OSDNativeSupport

final class RoleNamesTests: XCTestCase {
    // The words of macOS 27 itself, as Maps and TextEdit gave them on a French Mac (31 Dec 2026).
    func testOtherLanguagesComeBackInEnglish() {
        for (word, role, name) in [("fenêtre standard", "AXWindow", "standard window"), ("onglet", "AXRadioButton", "tab"), ("Bouton", "AXButton", "button"), ("zone de saisie de texte", "AXTextArea", "text entry area"),
                                   ("Barre d’outils", "AXToolbar", "toolbar"), ("botón", "AXButton", "button"), ("Taste", "AXButton", "button")] {
            XCTAssertEqual(RoleNames.inEnglish(word, role: role), name, word)
        }
    }

    func testEnglishAndTheAppsOwnNamesStay() {
        for word in ["button", "Standard Window", "editor", "html content", "color picker"] { XCTAssertEqual(RoleNames.inEnglish(word, role: "AXGroup"), word.lowercased()) }
        XCTAssertEqual(RoleNames.inEnglish("contenu html", role: "AXWebArea"), "html content")
    }

    func testTheSameWordForTwoPartsIsChosenByTheRole() {
        let names = RoleNames(tables: ["English": ["AXButton": "button", "AXKey": "key"], "German": ["AXButton": "Taste", "AXKey": "Taste"]])
        XCTAssertEqual(names.inEnglish("Taste", role: "AXKey"), "key")
        XCTAssertEqual(names.inEnglish("Taste", role: "AXButton"), "button")
    }
}
