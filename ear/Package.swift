// swift-tools-version: 6.2
// JarvisEar: reads what was said on the Mac's Neural Engine, in a process of its own (src/voice/neural.js talks to it).
import PackageDescription

let package = Package(
    name: "JarvisEar",
    platforms: [.macOS(.v14)],
    dependencies: [.package(url: "https://github.com/FluidInference/FluidAudio", exact: "0.18.8", traits: [])],
    targets: [
        .executableTarget(name: "JarvisEar", dependencies: [.product(name: "FluidAudio", package: "FluidAudio")], path: "Sources/JarvisEar",
                          swiftSettings: [.swiftLanguageMode(.v5)]),
    ]
)
