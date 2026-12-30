// swift-tools-version: 5.10
// JarvisDraw: draws a picture on an Excalidraw board of its own, stroke by stroke with Jarvis's pointer (src/agent/native-tools/draw.js starts it).
import PackageDescription

let package = Package(
    name: "JarvisDraw",
    platforms: [.macOS(.v14)],
    targets: [
        .target(name: "Painter", path: "Sources/Painter", cxxSettings: [.unsafeFlags(["-O3", "-ffast-math"])]),
        .executableTarget(
            name: "JarvisDraw", dependencies: ["Painter"], path: "Sources/JarvisDraw", exclude: ["Info.plist"],
            linkerSettings: [.linkedFramework("AppKit"), .linkedFramework("WebKit"), .linkedFramework("Vision"),
                             .unsafeFlags(["-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", "\(Context.packageDirectory)/Sources/JarvisDraw/Info.plist"])]
        ),
    ],
    cxxLanguageStandard: .cxx17
)
