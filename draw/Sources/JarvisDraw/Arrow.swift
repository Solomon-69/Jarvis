// Jarvis's own pointer on the board: the app's own picture (PointerPicture.swift) and its own stretch (PointerStretch.swift), both linked from app/.
// It glides to where the strokes are, at every picture the screen shows, long and thin while it is fast, and never jumps. The strokes don't wait for it.
import AppKit

final class Arrow: NSView {
    /// As BluePointer and SecondPointer have them.
    private static let size = CGSize(width: 23, height: 23), tip = CGPoint(x: 3.5, y: 3.5), scale: CGFloat = 1.15
    /// The time in which it makes up most of the way to the stroke that is being drawn, and over which its speed is smoothed.
    private static let lag = 0.032, calm = 0.05
    private let drop = CALayer()
    private var link: CADisplayLink?, last = CACurrentMediaTime(), at = CGPoint.zero, seen = false, speed = CGVector.zero, stretch = PointerStretch()
    /// Where the pointer draws now, from the top left corner of the board. Set from the main thread.
    var goal = CGPoint.zero
    /// How far the place it is shown at lies from the place it draws at: the strokes are made on a board out of sight and come up somewhere else.
    var shift = CGPoint.zero
    /// How large the board is shown there.
    var zoom: CGFloat = 1

    override var isFlipped: Bool { true }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    init(frame: NSRect, paint: PointerPaint) {
        super.init(frame: frame)
        wantsLayer = true
        autoresizingMask = [.width, .height]
        let s = Self.size, t = Self.tip
        self.paint(paint)
        drop.contentsGravity = .resizeAspect
        drop.bounds = CGRect(origin: .zero, size: s)
        drop.anchorPoint = CGPoint(x: t.x / s.width, y: t.y / s.height)
        drop.setAffineTransform(CGAffineTransform(scaleX: Self.scale, y: Self.scale))
        drop.opacity = 0
        layer?.addSublayer(drop)
    }
    required init?(coder: NSCoder) { nil }

    /// Its colours: orange while Claude has the Mac, as everywhere. They may change in the middle of a drawing.
    func paint(_ paint: PointerPaint) {
        let s = Self.size, t = Self.tip
        drop.contents = BrandMark.pointerImage(size: CGSize(width: s.width * 4, height: s.height * 4), tip: CGPoint(x: t.x * 4, y: t.y * 4), paint: paint)
    }

    func show() {
        guard link == nil else { return }
        if !seen { at = CGPoint(x: bounds.midX, y: bounds.maxY + 20) }
        seen = true
        link = displayLink(target: self, selector: #selector(step))
        link?.add(to: .main, forMode: .common)
        drop.opacity = 1
        last = CACurrentMediaTime()
    }

    func hide() {
        link?.invalidate()
        link = nil
        drop.opacity = 0 // fades by itself
    }

    @objc private func step() {
        let now = CACurrentMediaTime(), gone = max(0.001, now - last), part = 1 - exp(-gone / Self.lag), keep = exp(-gone / Self.calm)
        last = now
        let to = CGPoint(x: at.x + (goal.x * zoom + shift.x - at.x) * part, y: at.y + (goal.y * zoom + shift.y - at.y) * part)
        speed = CGVector(dx: speed.dx * keep + (to.x - at.x) / gone * (1 - keep), dy: speed.dy * keep + (to.y - at.y) / gone * (1 - keep))
        at = to
        stretch.flow(CGVector(dx: speed.dx, dy: -speed.dy)) // this view counts y downwards, PointerStretch gives layers that count it upwards
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        drop.position = at
        drop.setAffineTransform(stretch.transform.scaledBy(x: Self.scale, y: Self.scale))
        CATransaction.commit()
    }
}
