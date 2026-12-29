// The sheet behind "Add a relay" and Edit on a relay card (RelayCardsSection): name, base URL, Type
// (auto-detect, OpenAI or Anthropic), Key, model and a fallback,
// Test connection (one tiny request through the service, so the result is what the service will see), and
// Save or Save and use. The key goes to the service, which keeps it for Jarvis only, never in config.json;
// an existing key is never shown, and an empty field keeps it.
import SwiftUI

struct RelayEdit: Identifiable {
    let id = UUID()
    var existing: String?
    var name = ""
    var baseUrl = ""
    var model = ""
    var convention = "pixels"
    var hasKey = false
    var format = "auto"
    var fallbacks: [String] = []
    var fallback = ""
    /// Optional brand mark for the sheet header (from app/Resources/Brands, e.g. "openai").
    var brand: String? = nil
    /// The other providers, for the fallback picker.
    var others: [String] = []

    init(others: [String] = []) { self.others = others }
    /// Makers whose address and a current model are filled in, so only the key is left to paste.
    enum Known: String, CaseIterable {
        case openai, gemini, openrouter
        var title: String { self == .openai ? "OpenAI" : self == .gemini ? "Gemini" : "OpenRouter" }
        var brand: String? { self == .openai ? "openai" : nil }
        var url: String {
            switch self {
            case .openai: return "https://api.openai.com/v1"
            case .gemini: return "https://generativelanguage.googleapis.com/v1beta/openai"
            case .openrouter: return "https://openrouter.ai/api/v1"
            }
        }
        var model: String { self == .openai ? "gpt-6.2-sol" : self == .gemini ? "gemini-4-neon" : "google/gemini-4-neon" }
        var convention: String { self == .openai ? "pixels" : "norm1000yx" }
    }

    static func known(_ k: Known, others: [String]) -> RelayEdit {
        var e = RelayEdit(others: others), name = k.rawValue, n = 2
        while others.contains(name) { name = "\(k.rawValue)-\(n)"; n += 1 }
        e.name = name
        e.baseUrl = k.url
        e.format = "openai"
        e.model = k.model
        e.convention = k.convention
        e.brand = k.brand
        return e
    }

    init(_ p: RelayProvider, others: [String]) {
        self.others = others.filter { $0 != p.name }
        format = p.format ?? "openai"
        fallbacks = p.fallbacks ?? []
        fallback = fallbacks.first ?? ""
        existing = p.name
        name = p.name
        baseUrl = p.base_url ?? ""
        model = p.model ?? ""
        convention = p.convention ?? "pixels"
        hasKey = p.key != "none"
    }
}

struct RelaySheet: View {
    @State var edit: RelayEdit
    let base: URL
    @Environment(\.dismiss) private var dismiss
    @State private var key = ""
    @State private var busy = false
    @State private var test: RelayTest?
    @State private var error: String?

    private var trimmedKey: String { key.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var ready: Bool { !edit.name.isEmpty && !edit.baseUrl.isEmpty && !edit.model.isEmpty }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 12) {
                if let brand = edit.brand {
                    BrandTile(brand: brand)
                } else {
                    MonogramTile(letters: "", colors: (Color(hex: BrandPalette.sky), Color(hex: BrandPalette.azure)), symbol: "arrow.triangle.branch")
                }
                VStack(alignment: .leading, spacing: 3) {
                    Text(edit.existing == nil ? "Add a relay" : "Edit \(edit.existing ?? "")").font(.title2.weight(.semibold))
                    Text("Any OpenAI- or Anthropic-format API: a relay (中转站), a gateway or your own server.").foregroundStyle(.secondary)
                }
            }
            Form {
                TextField("Name", text: $edit.name, prompt: Text(verbatim: "my-relay")).disabled(edit.existing != nil)
                TextField("Base URL", text: $edit.baseUrl, prompt: Text(verbatim: "https://relay.example.com/v1"))
                Picker("Type", selection: $edit.format) {
                    Text("Detect automatically").tag("auto")
                    Text("OpenAI (Chat Completions)").tag("openai")
                    Text("Anthropic (Messages)").tag("anthropic")
                }
                SecureField("Key", text: $key, prompt: edit.hasKey ? Text("Saved · paste to replace") : Text("Paste a key"))
                HStack {
                    TextField("Model", text: $edit.model, prompt: Text(verbatim: "gpt-4o"))
                    if let ids = test?.models, !ids.isEmpty {
                        Menu("Pick") { ForEach(ids, id: \.self) { id in Button(id) { edit.model = id } } }.fixedSize()
                    }
                }
                Picker("Coordinates", selection: $edit.convention) {
                    ForEach(ConfigFile.conventions, id: \.self) { Text(verbatim: $0).tag($0) }
                }
                Picker("If it fails, use", selection: $edit.fallback) {
                    Text("Nothing else").tag("")
                    ForEach(edit.others, id: \.self) { Text(verbatim: $0).tag($0) }
                }
            }
            .formStyle(.grouped)
            .frame(height: 340)
            Text("The key is kept on this Mac for Jarvis only, never in config.json or a log. Coordinates: pixels suits most hosted models; Qwen models answer in norm1000.")
                .font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                Button { Task { await runTest() } } label: { Label("Test connection", systemImage: "bolt.horizontal.circle") }
                    .disabled(!ready || busy)
                if busy { ProgressView().controlSize(.small) }
                if let test, test.ok == true {
                    Label("Connected in \(test.ms ?? 0) ms", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                    if let f = test.format { Text(f == "anthropic" ? "Anthropic format" : "OpenAI format").foregroundStyle(.secondary) }
                }
            }
            if let test, test.ok != true { RelayTestNote(test: test, model: edit.model) }
            if let error { Text(verbatim: error).font(.caption).foregroundStyle(.red) }
            Spacer(minLength: 0)
            HStack {
                Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
                Spacer()
                Button("Save") { Task { await save(use: false) } }.disabled(!ready || busy)
                Button("Save and use") { Task { await save(use: true) } }.buttonStyle(PillStyle(accent: true)).keyboardShortcut(.defaultAction)
                    .disabled(!ready || busy)
            }
        }
        .padding(22)
        .frame(width: 560, height: 650)
    }

    private var body_: [String: Any] {
        var b: [String: Any] = ["name": edit.name.trimmingCharacters(in: .whitespaces), "base_url": edit.baseUrl, "model": edit.model.trimmingCharacters(in: .whitespaces),
                                "convention": edit.convention, "format": edit.format,
                                "fallbacks": edit.fallback.isEmpty ? [] : [edit.fallback] + edit.fallbacks.filter { $0 != edit.fallback && $0 != edit.name }]
        if !trimmedKey.isEmpty { b["api_key"] = trimmedKey }
        return b
    }

    private func runTest() async {
        busy = true
        error = nil
        test = await RelayClient.test(base, body_)
        // Detected: show the format that answered, and save that one.
        if edit.format == "auto", test?.ok == true, let f = test?.format { edit.format = f }
        if test == nil { error = String(ui: "The Jarvis service did not answer.") }
        busy = false
    }

    /// Save and use switches only when the service's test passes; a failed test keeps the sheet open with the reason.
    private func save(use: Bool) async {
        busy = true
        error = nil
        var b = body_
        if use { b["use"] = true }
        let r = await RelayClient.set(base, b)
        busy = false
        guard let r else { error = String(ui: "The Jarvis service did not answer."); return }
        if let e = r.error { error = e; return }
        // A key typed here replaces one pasted under Provider earlier, as the service now uses this one.
        if !trimmedKey.isEmpty { ModelKeys.delete(edit.name) }
        if use, r.switched == nil {
            // Saved, not switched: the test failed. Keep the sheet open on what went wrong.
            test = r.test
            edit.hasKey = edit.hasKey || !trimmedKey.isEmpty
            edit.existing = edit.name
            key = ""
            return
        }
        dismiss()
    }
}
