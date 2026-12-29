// Jarvis's own pointer, and one more in its own colour for each part of a task that runs beside another part (PointerSlots). They come out of the
// first pointer, and each goes again when its part has done nothing for a while. All are drawn by SecondPointer.
import AppKit

@MainActor
final class SecondPointers {
    private let first = SecondPointer()
    private var others: [Int: SecondPointer] = [:]
    private var rests: [Int: Timer] = [:]
    private var slots = PointerSlots()
    private var working = false
    private static let quiet: TimeInterval = 4

    func work(_ on: Bool) {
        working = on
        first.work(on)
        guard !on else { return }
        rests.values.forEach { $0.invalidate() }
        rests = [:]
        others.values.forEach { $0.work(false) }
        slots.freeAll()
    }

    func recolour() { first.recolour() } // the parts keep their colours, so that they stay apart

    /// `id`: whose step it is; `point` in top-left global screen points.
    func glide(id: String, to point: CGPoint, speed: Double = 1) {
        guard working else { return }
        let place = slots.place(for: id)
        guard place > 0 else { return first.glide(to: point, speed: speed) }
        let pointer = others[place] ?? SecondPointer(paint: BrandPalette.parts[(place - 1) % BrandPalette.parts.count])
        others[place] = pointer
        pointer.work(true)
        pointer.glide(to: point, speed: speed, from: first.spot)
        rests[place]?.invalidate()
        rests[place] = Timer.scheduledTimer(withTimeInterval: Self.quiet, repeats: false) { [weak self] _ in Task { @MainActor in self?.rest(place) } }
    }

    private func rest(_ place: Int) {
        rests[place]?.invalidate()
        rests[place] = nil
        others[place]?.work(false)
        slots.free(place)
    }
}
