// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "Toiles", platforms: [.macOS(.v13)], products: [
    .executable(name: "Toiles", targets: ["Toiles"])
], targets: [
    .target(name: "ToilesCore"),
    .executableTarget(name: "Toiles", dependencies: ["ToilesCore"]),
    .testTarget(name: "ToilesCoreTests", dependencies: ["ToilesCore"])
])
