// Whoever speaks to Jarvis through Parakeet v3 moves to its successor for the chip of this Mac once, by itself: it hears more and leaves the
// processor free. It is fetched in the background, not over a phone's connection, and used from the moment it is whole; what was used until
// then stays installed. Whoever chooses another model afterwards keeps that.
import Foundation
import Network

@MainActor
enum ChipVoice {
    static let old = LocalVoiceModels.prefix + "parakeet-tdt-0.6b-v3", id = "parakeet-ultra"
    private static let key = "movedToChipVoice"
    private static var asked = false

    /// Looks at the list each time it is read.
    static func look(_ list: LocalVoiceList, settings: AppSettings = .shared, store: UserDefaults = .standard) {
        guard !store.bool(forKey: key), settings.speechEngine == old, let new = list.models.first(where: { $0.id == id }), new.recommended == true else { return }
        if new.installed {
            store.set(true, forKey: key)
            settings.speechEngine = LocalVoiceModels.prefix + id
            LocalVoiceModels.shared.load(id)
        } else if !asked, !new.downloading {
            asked = true
            Task { if await isPlainNetwork() { LocalVoiceModels.shared.install(id) } else { asked = false } }
        }
    }

    /// When the app opens: the model that is in use is loaded as soon as the service answers, so the first words need not wait for it.
    static func warm() {
        Task {
            let models = LocalVoiceModels.shared
            for _ in 0..<60 where models.list == nil { models.refresh(); try? await Task.sleep(for: .seconds(1)) }
            if let id = LocalVoiceModels.modelID(engine: AppSettings.shared.speechEngine), models.model(id)?.installed == true { models.load(id) }
        }
    }

    private static func isPlainNetwork() async -> Bool {
        let m = NWPathMonitor()
        defer { m.cancel() }
        m.start(queue: .global())
        for _ in 0..<20 {
            try? await Task.sleep(for: .milliseconds(100))
            if m.currentPath.status == .satisfied { return !m.currentPath.isExpensive && !m.currentPath.isConstrained }
        }
        return false
    }
}
