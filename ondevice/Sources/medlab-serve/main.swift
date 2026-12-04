// macOS only. Serves MedGemma over an OpenAI-compatible endpoint so the med-lab gateway can use it:
//   MEDLAB_SERVE_KEY=secret swift run medlab-serve        (listens on 127.0.0.1:8080)
//   MEDGEMMA_URL=http://127.0.0.1:8080 BACKEND_API_KEY=secret  (gateway env)
import Foundation
import MedGemmaKit
import Network

guard let key = ProcessInfo.processInfo.environment["MEDLAB_SERVE_KEY"], !key.isEmpty else {
    fputs("MEDLAB_SERVE_KEY is required\n", stderr); exit(1)
}
let port = UInt16(ProcessInfo.processInfo.environment["PORT"] ?? "8080") ?? 8080
let engine = MedGemmaEngine()
try await engine.load()

func reply(_ c: NWConnection, _ code: Int, _ json: [String: Any]) {
    let body = (try? JSONSerialization.data(withJSONObject: json)) ?? Data()
    let head = "HTTP/1.1 \(code) OK\r\nContent-Type: application/json\r\nContent-Length: \(body.count)\r\nConnection: close\r\n\r\n"
    c.send(content: Data(head.utf8) + body, completion: .contentProcessed { _ in c.cancel() })
}

func handle(_ c: NWConnection) {
    c.start(queue: .global())
    c.receive(minimumIncompleteLength: 1, maximumLength: 1_000_000) { data, _, _, _ in
        guard let data, let text = String(data: data, encoding: .utf8) else { return c.cancel() }
        let parts = text.components(separatedBy: "\r\n\r\n")
        let headers = parts[0].lowercased()
        guard headers.contains("authorization: bearer \(key.lowercased())") else {
            return reply(c, 401, ["error": "invalid api key"])
        }
        guard parts[0].hasPrefix("POST /v1/chat/completions"),
              let obj = try? JSONSerialization.jsonObject(with: Data(parts.dropFirst().joined(separator: "\r\n\r\n").utf8)) as? [String: Any],
              let msgs = obj["messages"] as? [[String: Any]],
              let prompt = msgs.last?["content"] as? String
        else { return reply(c, 404, ["error": "not found or bad body"]) }
        let maxTokens = obj["max_tokens"] as? Int ?? 1024
        Task {
            do {
                let out = try await engine.respond(prompt: prompt, maxTokens: maxTokens)
                reply(c, 200, ["choices": [["message": ["role": "assistant", "content": out]]]])
            } catch { reply(c, 500, ["error": error.localizedDescription]) }
        }
    }
}

let listener = try NWListener(using: .tcp, on: NWEndpoint.Port(rawValue: port)!)
listener.newConnectionHandler = handle
listener.start(queue: .main)
print("medlab-serve on 127.0.0.1:\(port). \(MedGemmaEngine.notice)")
dispatchMain()
