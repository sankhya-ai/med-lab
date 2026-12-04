# On-device MedGemma 2 (macOS + iOS)

Swift package that runs MedGemma 2 E4B (4-bit, MLX) on Apple silicon. No server, no cloud after the first weights download.

STATUS: uncompiled draft. Written on Linux with no Swift or Xcode, from the mlx-swift-lm docs. Expect small API fixes on first build. Nothing here has run on a device.

## Use
- iOS or macOS app: add the package, then `MedGemmaChatView()` or `MedGemmaEngine().load()` and `.stream(prompt:)`.
- Mac as a backend for the med-lab gateway: `MEDLAB_SERVE_KEY=... swift run medlab-serve`, then set `MEDGEMMA_URL=http://127.0.0.1:8080` and `BACKEND_API_KEY=...` on the gateway.

## Device limits
- Weights: `nativ-community/medgemma-2-E4B-it-4bit` (MLX conversion of google/medgemma-2-E4B-it, license gated by Google). About 3.7 GB loaded.
- iOS caps an app near 6 GB. Practical on iPhone 15 Pro and newer; a 6 GB+ device. An iPhone 11 (4 GB) cannot run E4B; the engine refuses to load with a clear message instead of crashing.
- For iOS add the `com.apple.developer.kernel.increased-memory-limit` entitlement.
- Image input (X-rays) is supported by the model but not wired in this draft: text only.

Research use only. Not a medical device. Not for clinical decisions.
