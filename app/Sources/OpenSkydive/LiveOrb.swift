// The mark in the corner, alive: its colours always flow, slowly at rest and quicker while it listens or works; its size never changes.
// The arrow floats at rest and while it listens: it moves about only while the pointer is Jarvis's too (WorkState). While a task runs it glides to a place, presses, and glides on,
// with a ripple running round the edge.
import AppKit
import SwiftUI

enum OrbMood { case rest, listening, working }

struct LiveOrb: NSViewRepresentable {
    var mood: OrbMood, still: Bool
    /// Orange while Claude works the Mac, black while Codex does.
    var guest = BrandTheme.Guest.nobody

    func makeNSView(context: Context) -> OrbView { OrbView(frame: NSRect(x: 0, y: 0, width: 56, height: 56)) }
    func updateNSView(_ v: OrbView, context: Context) { v.set(mood, still: still, guest: guest) }
}

final class OrbView: NSView {
    private let glass = CAMetalLayer(), arrow = CALayer(), milk = CAGradientLayer(), shape = CAShapeLayer(), edge = CAShapeLayer(), ring = CAShapeLayer(), clip = CAShapeLayer()
    private var link: CADisplayLink?, last: CFTimeInterval = 0
    /// With nobody at the Mac for this long there is no one to see the colours: they rest until a hand is back, which saves battery.
    private static let awaySeconds = 120.0
    private var watch: Timer?, looked: CFTimeInterval = 0
    private static var away: Double { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: CGEventType(rawValue: ~0)!) }
    private var mood = OrbMood.rest, still = false
    private var phase: Double = 3, speed = 0.55, stir = 0.0
    private var x = 0.0, y = 0.0, turn = 0.0, size = 1.0, vx = 0.0, vy = 0.0, clock = 0.0, step = 0.0, place = 0, press = 0.0
    /// Where the arrow goes while it works, in the drawing's units (the orb is 584 across).
    private static let places: [(Double, Double)] = [(-34, -20), (30, -30), (36, 22), (-22, 32), (4, -6)]

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.masksToBounds = false
        if let s = OrbShader.shared { glass.device = s.device }
        glass.pixelFormat = .bgra8Unorm
        glass.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        glass.isOpaque = false
        glass.framebufferOnly = true
        ring.fillColor = nil
        ring.strokeColor = .white
        arrow.shadowColor = BrandMark.arrowShadow
        arrow.shadowOpacity = 1
        milk.colors = BrandMark.milk.map { BrandMark.rgb($0.1, $0.2) }
        milk.locations = BrandMark.milk.map { NSNumber(value: Double($0.0)) }
        milk.mask = shape
        edge.fillColor = BrandMark.rgb(0xffffff, 0.35)
        arrow.addSublayer(milk)
        arrow.addSublayer(edge)
        [glass, ring, arrow].forEach { layer?.addSublayer($0) }
        ring.mask = clip
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    /// Clicks belong to the button round it.
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override var isFlipped: Bool { true }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        let scale = window?.backingScaleFactor ?? 2
        glass.frame = bounds
        glass.contentsScale = scale
        glass.drawableSize = CGSize(width: bounds.width * scale, height: bounds.height * scale)
        ring.frame = bounds
        clip.frame = bounds
        clip.path = CGPath(ellipseIn: bounds.insetBy(dx: bounds.width * 0.045, dy: bounds.height * 0.045), transform: nil)
        let k = unit
        // The gradient's box has (0,0) of the drawing units in its middle, so the shapes in it start there.
        let half = 130 * k, box = CGRect(x: -half, y: -half, width: 2 * half, height: 2 * half)
        let inBox = CGAffineTransform(translationX: half, y: half).scaledBy(x: k, y: k)
        milk.frame = box
        milk.startPoint = CGPoint(x: 0.5 + BrandMark.milkFrom.x / 260, y: 0.5 + BrandMark.milkFrom.y / 260)
        milk.endPoint = CGPoint(x: 0.5 + BrandMark.milkTo.x / 260, y: 0.5 + BrandMark.milkTo.y / 260)
        shape.frame = milk.bounds
        shape.path = BrandMark.orbArrow.copy(using: [inBox])
        edge.path = BrandMark.orbArrowEdge.copy(using: [CGAffineTransform(scaleX: k, y: k)])
        arrow.shadowPath = BrandMark.orbArrow.copy(using: [CGAffineTransform(scaleX: k, y: k)])
        arrow.shadowRadius = 22 * k
        arrow.shadowOffset = CGSize(width: 0, height: 8 * k)
        [arrow, milk, shape, edge].forEach { $0.contentsScale = scale }
        CATransaction.commit()
        draw()
    }

    private var unit: CGFloat { bounds.width / 630 }

    override func viewDidMoveToWindow() { super.viewDidMoveToWindow(); run() }

    /// The colour turns within about a third of a second; with less motion asked for, at once.
    private var guest = BrandTheme.Guest.nobody, warm = 0.0

    func set(_ mood: OrbMood, still: Bool, guest: BrandTheme.Guest) {
        if guest != self.guest {
            self.guest = guest
            let claude = guest == .claude
            if still { warm = Double(guest.warm) }
            milk.colors = (claude ? BrandMark.warmMilk : BrandMark.milk).map { BrandMark.rgb($0.1, $0.2) }
            arrow.shadowColor = claude ? BrandMark.warmShadow : BrandMark.arrowShadow
            if watch != nil || link == nil { run() }
        }
        guard mood != self.mood || still != self.still || (link == nil && watch == nil) else { return }
        (self.mood, self.still) = (mood, still)
        run()
    }

    /// Moving costs little and even less at rest; hidden or with less motion asked for, it stands still.
    private func run() {
        watch?.invalidate(); watch = nil
        guard window != nil, !still else { link?.invalidate(); link = nil; return draw() }
        if link == nil {
            let l = displayLink(target: self, selector: #selector(tick(_:)))
            l.add(to: .main, forMode: .common)
            link = l
            last = 0
        }
        // Only the arrow's moves need every frame; colours that flow look the same at 30.
        link?.preferredFrameRateRange = switch mood {
        case .rest: CAFrameRateRange(minimum: 8, maximum: 12, preferred: 10)
        case .listening: CAFrameRateRange(minimum: 24, maximum: 30, preferred: 30)
        case .working: CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
        }
    }

    @objc private func tick(_ l: CADisplayLink) {
        guard window?.occlusionState.contains(.visible) == true else { return }
        let turned = abs(warm - Double(guest.warm)) < 0.01 && stir < 0.02 // it dozed off in Claude's orange while nobody was there (29 Dec 2026)
        if mood == .rest, turned, l.timestamp - looked > 5 {
            looked = l.timestamp
            if Self.away > Self.awaySeconds { return doze() }
        }
        let dt = last == 0 ? 0.016 : min(0.05, l.timestamp - last)
        last = l.timestamp
        advance(dt)
        draw()
    }

    private func doze() {
        link?.invalidate(); link = nil
        let t = Timer(timeInterval: 1.5, repeats: true) { [weak self] t in
            MainActor.assumeIsolated {
                guard let self else { return t.invalidate() }
                if Self.away < 3 { self.run() }
            }
        }
        t.tolerance = 0.5
        RunLoop.main.add(t, forMode: .common)
        watch = t
    }

    func advance(_ dt: Double) {
        speed += ((mood == .rest ? 0.55 : mood == .listening ? 1.7 : 3.4) - speed) * (1 - exp(-dt * 5))
        stir += ((mood == .rest ? 0 : mood == .listening ? 0.45 : 1) - stir) * (1 - exp(-dt * 3))
        warm += (Double(guest.warm) - warm) * (1 - exp(-dt * 9))
        phase += dt * speed
        clock += dt
        var tx = 9 * sin(clock * 0.7), ty = 7 * sin(clock * 0.53 + 1), tr = 0.03 * sin(clock * 0.6), ts = 1.0
        press = 0
        switch mood {
        case .rest, .listening: step = 0.2 // listening shows in the colours, which flow faster
        case .working:
            step += dt
            if step > 1.25 { step = 0; place = (place + 1) % Self.places.count }
            (tx, ty) = Self.places[place]
            tr = (tx - x) * 0.004
            let c = step - 0.72
            if c > 0, c < 0.26 { ts = 1 - 0.17 * sin(.pi * c / 0.26) }
            if c > 0.1, c < 0.53 { press = (c - 0.1) / 0.43 }
        }
        let stiff = mood == .working ? 70.0 : 26, damp = mood == .working ? 14.5 : 9
        vx += ((tx - x) * stiff - vx * damp) * dt; vy += ((ty - y) * stiff - vy * damp) * dt
        x += vx * dt; y += vy * dt
        turn += (tr - turn) * min(1, dt * 9)
        size += (ts - size) * min(1, dt * 30)
    }

    private func draw() {
        guard bounds.width > 0, glass.drawableSize.width > 0 else { return }
        OrbShader.shared?.draw(OrbLook(phase: Float(phase), stir: Float(stir), warm: Float(warm)), on: glass)
        let k = Double(unit), mid = CGPoint(x: bounds.midX + x * k, y: bounds.midY + y * k)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        arrow.position = mid
        arrow.transform = CATransform3DScale(CATransform3DMakeRotation(turn, 0, 0, 1), size, size, 1)
        ring.opacity = press > 0 ? Float(0.75 * (1 - press)) : 0
        if press > 0 {
            let r = bounds.width * (0.06 + 0.31 * press), c = CGPoint(x: mid.x - 60 * k, y: mid.y - 60 * k)
            ring.path = CGPath(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r), transform: nil)
            ring.lineWidth = bounds.width * 0.022 * (1 - press) + 0.4
        }
        CATransaction.commit()
    }
}
