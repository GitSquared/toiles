import Foundation

public struct ReleaseUpdate: Equatable, Sendable {
    public let version: String

    public var detailsURL: URL {
        // Construct this from the validated tag; never open a URL from a response body.
        URL(string: "https://github.com/GitSquared/toiles/releases/tag/v\(version)")!
    }

    private struct Release: Decodable {
        let tag_name: String
        let draft: Bool
        let prerelease: Bool
        let assets: [Asset]
    }

    private struct Asset: Decodable { let name: String }

    private static let endpoint = URL(string: "https://api.github.com/repos/GitSquared/toiles/releases/latest")!

    public static func check(installed: String) async throws -> ReleaseUpdate? {
        guard components(installed) != nil else { return nil }
        let data = try await HTTP.get(endpoint, limit: 128 * 1024)
        return try newerRelease(in: data, installed: installed)
    }

    static func newerRelease(in data: Data, installed: String) throws -> ReleaseUpdate? {
        let release = try JSONDecoder().decode(Release.self, from: data)
        guard !release.draft, !release.prerelease, release.tag_name.hasPrefix("v") else { return nil }
        let latest = String(release.tag_name.dropFirst())
        guard let current = components(installed), let remote = components(latest),
              current.lexicographicallyPrecedes(remote),
              release.assets.contains(where: { $0.name == "Toiles-\(latest)-macOS-universal.dmg" })
        else { return nil }
        return ReleaseUpdate(version: latest)
    }

    private static func components(_ value: String) -> [Int]? {
        let parts = value.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else { return nil }
        var result: [Int] = []
        for part in parts {
            guard !part.isEmpty, part.utf8.allSatisfy({ (48...57).contains($0) }),
                  let number = Int(part), String(number) == part else { return nil }
            result.append(number)
        }
        return result
    }
}
