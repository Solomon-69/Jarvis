// Settings > Connections: Onshape, for 3D models by voice. The keys go straight to the service, which tries them and keeps them on this Mac
// (src/onshape/tool.js); the fields are emptied, and no key is ever shown again.
import SwiftUI

struct OnshapeSection: View {
    @State private var access = ""
    @State private var secret = ""
    @State private var connected = SavedKeyFile.has("onshape")
    @State private var note = ""
    @State private var busy = false
    private static let page = URL(string: "https://cad.onshape.com/user/developer/apiKeys")!

    var body: some View {
        Section("Onshape") {
            LabeledContent {
                Text(connected ? "Connected" : "Not connected").foregroundStyle(.secondary)
            } label: {
                SettingLabel("3D models by voice", "\"Make a box with a lid in Onshape, 10 by 6 by 4 centimetres.\" A free account is enough; everybody can see the documents of a free account.")
            }
            if connected {
                Button("Disconnect") { send(["access": "", "secret": ""]) }.disabled(busy)
            } else {
                LabeledContent { Link("Open the page", destination: Self.page).foregroundStyle(Color.sky) } label: { SettingLabel("API key", "Sign in, press Create new API key, and paste both parts here.") }
                SecureField("Access key", text: $access)
                SecureField("Secret key", text: $secret)
                Button("Connect") { send(["access": access, "secret": secret]) }.disabled(busy || access.isEmpty || secret.isEmpty)
            }
            if !note.isEmpty { Text(note).font(.callout).foregroundStyle(.secondary) }
        }
    }

    private func send(_ keys: [String: Any]) {
        busy = true
        note = ""
        let client = AgentClient(base: URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)")!)
        Task {
            do { _ = try await client.post("agent/onshape", keys) } catch { note = error.localizedDescription }
            connected = SavedKeyFile.has("onshape")
            (access, secret, busy) = ("", "", false)
        }
    }
}
