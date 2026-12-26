// Keeps the orb out of the way. Its home is the top centre under the notch, or wherever the user dragged it; where an app has something there, it goes to the nearest free place and
// stays, until another app comes forward or something comes under it. A place the user drags it to is theirs: from then on it stays there.
import AppKit
import Combine

@MainActor
final class OrbKeeper {
    /// What the keeper needs of the orb: its home, its size on the screen, and whether it may move now.
    struct Orb {
        var home: () -> CGPoint
        /// The places it can rest at, by name (AppSettings.orbSide).
        var homes: () -> [String: CGPoint]
        var radius: () -> CGFloat
        var canMove: () -> Bool
        var move: (CGPoint) -> Void
    }

    private let orb: Orb, settings: AppSettings
    private var place: CGPoint
    private var memories: [String: OrbMemory] = [:]
    private var pending: Task<Void, Never>?, timer: Timer?, subs = Set<AnyCancellable>()
    private var app: String?, window: CGRect?
    /// Looks in a row at which something lay under it, the last look, and until when a page that moves does not move it again.
    private var strikes = 0, looked = Date.distantPast, calmUntil = Date.distantPast, moves = 0
    private static let store = "orbPlacesByHome", settle = 0.3, again = 0.6, every: TimeInterval = 3
    /// Where the last look wanted it, until the next one agrees.
    private var doubts = 0
    private var wanted: (key: String, to: CGPoint)?

    init(_ orb: Orb, settings: AppSettings) {
        self.orb = orb
        self.settings = settings
        place = orb.home()
    }

    func start() {
        guard timer == nil else { return }
        let c = NSWorkspace.shared.notificationCenter
        for n in [NSWorkspace.didActivateApplicationNotification, NSWorkspace.activeSpaceDidChangeNotification] {
            c.publisher(for: n).sink { [weak self] _ in Task { @MainActor in self?.changed() } }.store(in: &subs)
        }
        settings.$orbPin.dropFirst().removeDuplicates().sink { [weak self] _ in Task { @MainActor in self?.changed(after: 0) } }.store(in: &subs)
        let t = Timer(timeInterval: 1, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.tick() } }
        t.tolerance = 0.3
        RunLoop.main.add(t, forMode: .common)
        timer = t
        changed(after: 0)
    }

    /// Another app, space, screen or size: looks once it has settled, so that switching quickly moves nothing.
    func changed(after delay: Double = OrbKeeper.settle) {
        (strikes, moves, calmUntil, wanted, doubts) = (0, 0, .distantPast, nil, 0)
        if let pin = pinned { pending?.cancel(); return go(pin) }
        find(after: delay)
    }

    /// The user put it here. That is its home from now on, exactly under the notch or in a top corner when dropped near one; it still makes room for buttons.
    func dropped(at p: CGPoint) {
        pending?.cancel()
        place = p
        let size = Blob.screen.frame.size, share: [Double] = [Double(p.x / size.width), Double(p.y / size.height)]
        if let side = orb.homes().first(where: { $0.key != "own" && hypot(p.x - $0.value.x, p.y - $0.value.y) < 60 })?.key {
            settings.orbSide = side
        } else { (settings.orbOwn, settings.orbSide) = (share, "own") }
        if settings.orbPin != nil { settings.orbPin = share } else { changed(after: 0) }
    }

    /// The place the user chose, as a share of the screen: it fits another screen too.
    private var pinned: CGPoint? {
        guard let p = settings.orbPin, p.count == 2 else { return nil }
        let size = Blob.screen.frame.size, area = self.area
        return CGPoint(x: min(max(p[0] * size.width, area.minX), area.maxX), y: min(max(p[1] * size.height, area.minY), area.maxY))
    }

    private var area: CGRect {
        let s = Blob.screen, r = orb.radius() + 2, v = s.visibleFrame
        return CGRect(x: v.minX - s.frame.minX + r, y: s.frame.maxY - v.maxY + r, width: v.width - 2 * r, height: v.height - 2 * r)
    }

    private func tick() {
        guard !QuietHarness.on, settings.orbPin == nil, pending == nil, orb.canMove(), let front = NSWorkspace.shared.frontmostApplication else { return }
        // Nothing comes under it by itself while nobody, and no agent, touches the Mac.
        guard CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!) < Self.every + 1 else { return }
        let due = Date().timeIntervalSince(looked) >= Self.every, pid = front.processIdentifier, at = place, r = orb.radius(), was = window
        guard let display = Blob.screen.display else { return }
        pending = Task { [weak self] in
            let seen = await Task.detached(priority: .utility) { () -> (CGRect?, blocked: Bool, under: OrbUnder) in
                let w = OrbSight.window(of: pid)
                guard w == was, due else { return (w, false, .content) }
                let under = OrbSight.under(at, of: pid, radius: r)
                guard under == .nothing else { return (w, false, under) }
                let part = CGRect(x: (at.x - r).rounded() - 2, y: (at.y - r).rounded() - 2, width: 2 * r.rounded() + 6, height: 2 * r.rounded() + 6)
                let room = await OrbSight.look(display, part: part)
                return (w, !(room?.free(CGPoint(x: at.x - part.minX, y: at.y - part.minY), r) ?? true), under)
            }.value
            guard let self, !Task.isCancelled else { return }
            self.pending = nil
            if seen.0 != was { return self.changed() }
            guard due else { return }
            self.looked = Date()
            // Text that scrolls under it is nothing to flee from; a button, or something the app does not explain, is.
            self.strikes = seen.blocked || seen.under == .control ? self.strikes + 1 : 0
            guard self.strikes > 1, seen.under == .control || Date() > self.calmUntil else { return }
            // A page that scrolls under it: each move makes it more patient, and what it saw makes the next place better.
            self.moves += 1
            self.calmUntil = Date().addingTimeInterval(min(120, 6 * pow(2, Double(self.moves))))
            self.strikes = 0
            self.find(after: 0)
        }
    }

    private func find(after delay: Double) {
        pending?.cancel()
        pending = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            await self?.look()
            if !Task.isCancelled { self?.pending = nil }
        }
    }

    private func look() async {
        guard let front = NSWorkspace.shared.frontmostApplication, let display = Blob.screen.display else { return }
        let pid = front.processIdentifier, size = Blob.screen.frame.size, key = "\(front.bundleIdentifier ?? front.localizedName ?? "?")|\(Int(size.width))x\(Int(size.height))"
        let r = orb.radius(), choice = OrbChoice(home: orb.home(), area: area, radius: r + 4, tight: r), now = place, before = kept[key]
        var memory = memories[key] ?? OrbMemory()
        let got = await Task.detached(priority: .userInitiated) { () -> (CGPoint?, OrbMemory, CGRect?)? in
            let window = OrbSight.window(of: pid)
            guard let room = await OrbSight.look(display) else { return nil }
            let to = choice.pick(in: room, now: now, before: before, memory: memory) { OrbSight.under($0, of: pid, radius: r) }
            memory.note(room)
            return (to, memory, window)
        }.value
        // Without a picture (no permission yet) its home it is.
        guard !Task.isCancelled, settings.orbPin == nil, NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { return }
        looked = Date()
        guard let got else { return go(choice.home) }
        (memories[key], window, app) = (got.1, got.2, key)
        guard let to = got.0, orb.canMove() else { return }
        // It moves only when a second look a moment later says the same: a page that loads or a menu that opens passes by.
        guard hypot(to.x - place.x, to.y - place.y) > 1 else { return }
        guard let first = wanted, first.key == key, hypot(to.x - first.to.x, to.y - first.to.y) < 40 else {
            guard doubts < 4 else { doubts = 0; wanted = nil; return } // the screen keeps changing: it stays where it is
            doubts += 1
            wanted = (key, to)
            try? await Task.sleep(for: .seconds(Self.again))
            return Task.isCancelled ? () : await look()
        }
        (wanted, doubts) = (nil, 0)
        if to != choice.home, to != before { kept[key] = to }
        go(to)
    }

    private func go(_ p: CGPoint) {
        guard hypot(p.x - place.x, p.y - place.y) > 1 else { return }
        place = p
        orb.move(p)
    }

    /// The good place of each app, kept for the next time the app is opened.
    private var kept: [String: CGPoint] {
        get { (UserDefaults.standard.dictionary(forKey: Self.store) as? [String: [Double]] ?? [:]).compactMapValues { $0.count == 2 ? CGPoint(x: $0[0], y: $0[1]) : nil } }
        set { UserDefaults.standard.set(newValue.mapValues { [Double($0.x), Double($0.y)] }, forKey: Self.store) }
    }
}

extension NSScreen {
    var display: CGDirectDisplayID? { deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID }
}
