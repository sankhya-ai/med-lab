#if canImport(SwiftUI)
import SwiftUI

/// Drop-in chat screen for an iOS or macOS app. Everything runs on device.
@MainActor
public final class MedGemmaChatModel: ObservableObject {
    @Published public var answer = ""
    @Published public var status = "Not loaded"
    @Published public var busy = false
    private let engine = MedGemmaEngine()

    public init() {}

    public func load() async {
        status = "Loading (first run downloads about 3.7 GB)..."
        do { try await engine.load(); status = "Ready, offline-capable" }
        catch { status = error.localizedDescription }
    }

    public func ask(_ prompt: String) async {
        busy = true; answer = ""
        defer { busy = false }
        do { for try await c in try await engine.stream(prompt: prompt) { answer += c } }
        catch { answer = "Error: \(error.localizedDescription)" }
    }
}

public struct MedGemmaChatView: View {
    @StateObject private var model = MedGemmaChatModel()
    @State private var prompt = ""

    public init() {}

    public var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(model.status).font(.caption).foregroundStyle(.secondary)
            ScrollView { Text(model.answer).frame(maxWidth: .infinity, alignment: .leading) }
            Text(MedGemmaEngine.notice).font(.caption2).foregroundStyle(.secondary)
            HStack {
                TextField("Ask a research question", text: $prompt).textFieldStyle(.roundedBorder)
                Button("Ask") { Task { await model.ask(prompt) } }.disabled(model.busy || prompt.isEmpty)
            }
        }
        .padding()
        .task { await model.load() }
    }
}
#endif
