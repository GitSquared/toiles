import Foundation
@testable import ToilesCore
import XCTest

final class ReleaseCheckTests: XCTestCase {
    private func fixture(_ tag: String, draft: Bool = false, prerelease: Bool = false, hasDMG: Bool = true) throws -> Data {
        try JSONSerialization.data(withJSONObject: [
            "tag_name": tag, "draft": draft, "prerelease": prerelease,
            "html_url": "https://example.invalid/untrusted",
            "assets": hasDMG ? [["name": "Toiles-\(tag.dropFirst())-macOS-universal.dmg"]] : []
        ])
    }

    func testComparesVersionsNumericallyAndUsesCanonicalReleasePage() throws {
        let update = try ReleaseUpdate.newerRelease(in: fixture("v0.10.0"), installed: "0.9.9")
        XCTAssertEqual(update?.version, "0.10.0")
        XCTAssertEqual(update?.detailsURL.absoluteString, "https://github.com/GitSquared/toiles/releases/tag/v0.10.0")
        XCTAssertNil(try ReleaseUpdate.newerRelease(in: fixture("v0.10.0"), installed: "0.10.0"))
        XCTAssertNil(try ReleaseUpdate.newerRelease(in: fixture("v0.9.9"), installed: "0.10.0"))
    }

    func testIgnoresDraftsPreviewsAndReleasesWithoutAnInstaller() throws {
        XCTAssertNil(try ReleaseUpdate.newerRelease(in: fixture("v1.0.0", draft: true), installed: "0.1.0"))
        XCTAssertNil(try ReleaseUpdate.newerRelease(in: fixture("v1.0.0", prerelease: true), installed: "0.1.0"))
        XCTAssertNil(try ReleaseUpdate.newerRelease(in: fixture("v1.0.0", hasDMG: false), installed: "0.1.0"))
    }

    func testRejectsMalformedTags() throws {
        for tag in ["v1.0.0-rc.1", "v1.2", "v1.2.3/../other", "v1.2.3?x=y", "v01.0.0", "v+1.0.0", "1.0.0", "v99999999999999999999999.0.0"] {
            XCTAssertNil(try ReleaseUpdate.newerRelease(in: fixture(tag), installed: "0.1.0"), tag)
        }
    }
}
