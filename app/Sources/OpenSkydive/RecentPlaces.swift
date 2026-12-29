// The pill changes its width with its words, and the button at its end moves with it. A hand that aims at the button presses where it saw it: that
// place counts for as long as a hand needs.
import Foundation

struct RecentPlaces {
    static let kept: TimeInterval = 0.8
    private var places: [(until: Date, at: CGRect)] = []

    mutating func note(_ place: CGRect, _ now: Date = Date()) {
        places.removeAll { $0.until < now }
        if let last = places.indices.last, places[last].at == place { places[last].until = now.addingTimeInterval(Self.kept); return }
        places.append((now.addingTimeInterval(Self.kept), place))
    }

    /// `now`: where it is at this moment.
    func contains(_ p: CGPoint, now place: CGRect, _ now: Date = Date()) -> Bool {
        place.contains(p) || places.contains { $0.until >= now && $0.at.contains(p) }
    }
}
