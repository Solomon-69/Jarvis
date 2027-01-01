// Excalidraw greets an empty page with words: one at the top left, one under the tools, one in the middle, one at the bottom right. In the drawing window
// only a strip of the page is seen beside the white board, so they were cut off (Solomon, 1 Jan 2027: "that should not be cut off").
// Only sizes, so that a test can check them (test/draw-welcome.test.js).
import CoreGraphics

enum Welcome {
    static let margin: CGFloat = 16, top: CGFloat = 108, narrowest: CGFloat = 160

    /// `past`: how much of the page lies left of the board; `strip`: how much of that is seen. The words at the top left stand whole in the strip, in two
    /// lines where one is too long; the others would lie half under the board, and are not shown. Their arrow points at a button that is out of view.
    static func style(past: CGFloat, strip: CGFloat) -> String {
        let others = ".welcome-screen-center,.welcome-screen-decor-hint:not(.welcome-screen-decor-hint--menu)"
        guard strip >= narrowest else { return others + ",.welcome-screen-decor-hint{display:none!important}" }
        return others + ",.welcome-screen-decor-hint--menu svg{display:none!important}"
            + ".welcome-screen-decor-hint--menu{position:fixed!important;left:\(Int(past - strip + margin))px!important;top:\(Int(top))px!important;"
            + "width:\(Int(strip - 2 * margin))px!important;height:auto!important;margin:0!important;transform:none!important}"
            + ".welcome-screen-decor-hint--menu *{position:static!important;width:auto!important;max-width:100%!important;margin:0!important;transform:none!important;white-space:normal!important;text-align:left!important}"
    }
}
