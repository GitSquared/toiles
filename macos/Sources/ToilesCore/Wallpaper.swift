import Foundation
import CryptoKit
import ImageIO
import UniformTypeIdentifiers

public enum WallpaperError: Error { case invalidManifest, invalidImage, http, tooLarge }

public struct Manifest: Codable, Equatable {
    public let version: Int
    public let date, id, revision: String
    public let imageUrl: URL
    public let imageBytes, width, height: Int
    public let title, attribution: String
    public let detailUrl: URL

    public func validate(now: Date) throws {
        let origin = "https://toiles.gaby.dev"
        guard version == 1, date == ParisClock.day(now),
              id.range(of: "^(?:(?:cma|met|nga|rijks|staedel|nms|petitpalais|saam|smk|ycba|tepapa)-[1-9][0-9]{0,11}|wellcome-[a-z0-9]{8})$", options: .regularExpression) != nil,
              revision.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              imageUrl.absoluteString == "\(origin)/api/art/\(id)/\(revision)",
              detailUrl.absoluteString == "\(origin)/paintings/\(id)",
              (1...8_388_608).contains(imageBytes), (1...8192).contains(width),
              (1...8192).contains(height), width * height <= 48_000_000,
              !title.isEmpty, title.count <= 300, attribution.count <= 2000 else { throw WallpaperError.invalidManifest }
    }

    public func validateImage(_ data: Data) throws {
        guard data.count == imageBytes,
              SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == revision,
              let source = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetType(source) as String? == UTType.jpeg.identifier,
              CGImageSourceGetCount(source) == 1,
              let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              props[kCGImagePropertyPixelWidth] as? Int == width,
              props[kCGImagePropertyPixelHeight] as? Int == height,
              (props[kCGImagePropertyOrientation] as? Int ?? 1) == 1,
              CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary) != nil,
              CGImageSourceGetStatus(source) == .statusComplete else { throw WallpaperError.invalidImage }
    }
}

public enum ParisClock {
    public static func day(_ date: Date) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "Europe/Paris"); f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }
    public static func nextDay(_ date: Date) -> Date {
        var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "Europe/Paris")!
        return c.date(byAdding: .day, value: 1, to: c.startOfDay(for: date))!
    }
}

public enum HTTP {
    // Stream with a hard byte ceiling even when Content-Length is absent or false.
    public static func get(_ url: URL, limit: Int) async throws -> Data {
        try await read(url, limit: limit, configuration: .ephemeral)
    }

    static func read(_ url: URL, limit: Int, configuration: URLSessionConfiguration) async throws -> Data {
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 45)
        request.setValue("Toiles-macOS/0.1", forHTTPHeaderField: "User-Agent")
        configuration.timeoutIntervalForResource = 90
        configuration.httpShouldSetCookies = false
        configuration.httpCookieStorage = nil
        configuration.urlCredentialStorage = nil
        let session = URLSession(configuration: configuration)
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(for: request)
        guard let response = response as? HTTPURLResponse, response.statusCode == 200,
              response.url == url else { throw WallpaperError.http }
        guard response.expectedContentLength <= limit else { throw WallpaperError.tooLarge }
        var data = Data()
        for try await byte in bytes {
            guard data.count < limit else { throw WallpaperError.tooLarge }
            data.append(byte)
        }
        return data
    }
}

@MainActor public final class WallpaperEngine {
    public typealias Fetch = (URL, Int) async throws -> Data
    public typealias Setter = (URL, [String]) throws -> Void
    public private(set) var current: Manifest?
    public private(set) var busy = false
    public var paused = false
    private let directory: URL
    private let fetch: Fetch
    private let clock: () -> Date
    private let set: Setter
    private var applied = Set<String>()
    public static let endpoint = URL(string: "https://toiles.gaby.dev/api/wallpaper/v1")!

    public init(directory: URL, fetch: @escaping Fetch = HTTP.get, clock: @escaping () -> Date = Date.init, set: @escaping Setter) throws {
        self.directory = directory; self.fetch = fetch; self.clock = clock; self.set = set
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        if let data = try? Data(contentsOf: directory.appendingPathComponent("last-good.json")),
           let manifest = try? JSONDecoder().decode(Manifest.self, from: data),
           (try? manifest.validate(now: ISO8601DateFormatter().date(from: manifest.date + "T12:00:00Z") ?? Date.distantPast)) != nil,
           let image = try? Data(contentsOf: directory.appendingPathComponent(manifest.revision + ".jpg")),
           (try? manifest.validateImage(image)) != nil { current = manifest }
    }

    public func refresh(screens: [String], now: Date? = nil, force: Bool = false) async throws {
        guard !paused, !busy, !screens.isEmpty else { return }
        busy = true; defer { busy = false }
        let data = try await fetch(Self.endpoint, 32_768)
        let manifest = try JSONDecoder().decode(Manifest.self, from: data)
        try manifest.validate(now: now ?? clock())
        guard !paused, !Task.isCancelled else { return }
        let file = directory.appendingPathComponent(manifest.revision + ".jpg")
        if let cached = try? Data(contentsOf: file), (try? manifest.validateImage(cached)) != nil {} else {
            let image = try await fetch(manifest.imageUrl, 8_388_608)
            try manifest.validateImage(image)
            pruneCache(keeping: [current?.revision, manifest.revision].compactMap { $0 })
            try image.write(to: file, options: .atomic)
        }
        guard !paused, !Task.isCancelled else { return }
        // A download can straddle Paris midnight. Recheck the live date before
        // applying so yesterday's request cannot skip today's rotation.
        try manifest.validate(now: now ?? clock())
        let targets = screens.filter { force || current?.revision != manifest.revision || !applied.contains($0) }
        if !targets.isEmpty { try set(file, targets) }
        // Commit only after every requested display accepted the local original.
        try JSONEncoder().encode(manifest).write(to: directory.appendingPathComponent("last-good.json"), options: .atomic)
        if current?.revision != manifest.revision { applied = [] }
        applied.formUnion(targets); current = manifest
    }

    private func pruneCache(keeping revisions: [String]) {
        let names = Set(revisions.map { $0 + ".jpg" })
        for old in (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
            where old.pathExtension == "jpg" && !names.contains(old.lastPathComponent) {
            try? FileManager.default.removeItem(at: old)
        }
    }

    // Wake/docking can still use the validated last good original while offline.
    public func restoreToNewScreens(_ screens: [String]) throws {
        guard !paused, let manifest = current else { return }
        let targets = screens.filter { !applied.contains($0) }
        guard !targets.isEmpty else { return }
        let file = directory.appendingPathComponent(manifest.revision + ".jpg")
        try manifest.validateImage(Data(contentsOf: file))
        try set(file, targets)
        applied.formUnion(targets)
    }

    public func displaysChanged() { applied = [] }
}
