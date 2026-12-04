import Foundation
import HuggingFace
import MLXHuggingFace
import MLXLMCommon
import MLXLLM
import MLXVLM
import Tokenizers

/// Research use only. Not a medical device. Not for clinical decisions.
public enum MedGemmaVariant: String, Sendable, CaseIterable {
    /// ~3.7 GB resident at 4-bit. Needs a device with 6 GB+ RAM (iPhone 15 Pro or newer, any Apple silicon Mac).
    case e4b4bit = "nativ-community/medgemma-2-E4B-it-4bit"
    /// Higher quality, ~2x memory. Mac only.
    case e4b8bit = "nativ-community/medgemma-2-E4B-it-8bit"

    /// Rough weights size in bytes, used for the memory check before loading.
    var approxBytes: UInt64 {
        switch self {
        case .e4b4bit: return 3_700_000_000
        case .e4b8bit: return 7_500_000_000
        }
    }
}

public enum MedGemmaError: Error, LocalizedError {
    case notEnoughMemory(needed: UInt64, have: UInt64)
    case notLoaded

    public var errorDescription: String? {
        switch self {
        case let .notEnoughMemory(n, h):
            return "This device has \(h / 1_000_000_000) GB RAM; the model needs about \(n / 1_000_000_000) GB plus headroom. Use a Mac, or a newer iPhone."
        case .notLoaded: return "Model not loaded."
        }
    }
}

/// One loaded MedGemma 2 model. Same code path on macOS and iOS.
public actor MedGemmaEngine {
    public static let notice = "Research use only. Not for clinical decisions."

    private var container: ModelContainer?
    private let variant: MedGemmaVariant

    public init(variant: MedGemmaVariant = .e4b4bit) { self.variant = variant }

    /// Weights download from Hugging Face on first call and are cached on disk.
    public func load() async throws {
        let have = ProcessInfo.processInfo.physicalMemory
        // iOS caps an app near 6 GB; weights are only part of the budget (KV cache, activations).
        let needed = variant.approxBytes + 1_500_000_000
        guard have >= needed else { throw MedGemmaError.notEnoughMemory(needed: needed, have: have) }
        container = try await #huggingFaceLoadModelContainer(
            configuration: ModelConfiguration(id: variant.rawValue))
    }

    /// Streams text chunks for one prompt. Pass `system` to set a protocol or persona.
    public func stream(prompt: String, system: String? = nil, maxTokens: Int = 1024)
        throws -> AsyncThrowingStream<String, Error>
    {
        guard let container else { throw MedGemmaError.notLoaded }
        var params = GenerateParameters()
        params.maxTokens = maxTokens
        let session = ChatSession(container, instructions: system, generateParameters: params)
        return session.streamResponse(to: prompt)
    }

    /// Whole answer at once.
    public func respond(prompt: String, system: String? = nil, maxTokens: Int = 1024) async throws -> String {
        var out = ""
        for try await chunk in try stream(prompt: prompt, system: system, maxTokens: maxTokens) { out += chunk }
        return out
    }
}
