// swift-tools-version: 6.0
// On-device MedGemma 2 for macOS and iOS, using MLX Swift LM.
// UNCOMPILED DRAFT: written without Xcode or a Mac. Build and fix on a Mac first.
import PackageDescription

let package = Package(
    name: "MedGemmaOnDevice",
    platforms: [.macOS(.v14), .iOS(.v17)],
    products: [
        .library(name: "MedGemmaKit", targets: ["MedGemmaKit"]),
        .executable(name: "medlab-serve", targets: ["medlab-serve"]),
    ],
    dependencies: [
        .package(url: "https://github.com/ml-explore/mlx-swift-lm", .upToNextMinor(from: "3.32.3")),
        .package(url: "https://github.com/huggingface/swift-huggingface", from: "0.9.0"),
        .package(url: "https://github.com/huggingface/swift-transformers", from: "1.3.0"),
    ],
    targets: [
        .target(
            name: "MedGemmaKit",
            dependencies: [
                .product(name: "MLXLLM", package: "mlx-swift-lm"),
                .product(name: "MLXVLM", package: "mlx-swift-lm"),
                .product(name: "MLXLMCommon", package: "mlx-swift-lm"),
                .product(name: "MLXHuggingFace", package: "mlx-swift-lm"),
                .product(name: "HuggingFace", package: "swift-huggingface"),
                .product(name: "Tokenizers", package: "swift-transformers"),
            ]),
        .executableTarget(name: "medlab-serve", dependencies: ["MedGemmaKit"]),
        .testTarget(name: "MedGemmaKitTests", dependencies: ["MedGemmaKit"]),
    ]
)
