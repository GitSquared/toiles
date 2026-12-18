import XCTest
import AppKit
import CryptoKit
@testable import ToilesCore

@MainActor final class WallpaperTests: XCTestCase {
    let now = ISO8601DateFormatter().date(from: "2026-12-11T12:00:00Z")!
    func fixture() throws -> (Data, Data) {
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 12, pixelsHigh: 8, bitsPerSample: 8, samplesPerPixel: 3, hasAlpha: false, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        memset(bitmap.bitmapData!, 120, bitmap.bytesPerRow * 8)
        let image = bitmap.representation(using: .jpeg, properties: [:])!
        let hash = SHA256.hash(data: image).map { String(format: "%02x", $0) }.joined()
        let json: [String: Any] = ["version": 1, "date": "2026-12-11", "id": "cma-1", "revision": hash,
            "imageUrl": "https://toiles.gaby.dev/api/art/cma-1/\(hash)", "imageBytes": image.count,
            "width": 12, "height": 8, "title": "Fixture", "attribution": "Test · CC0", "detailUrl": "https://toiles.gaby.dev/paintings/cma-1"]
        return (try JSONSerialization.data(withJSONObject: json), image)
    }
    func directory() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: url) }
        return url
    }
    func testDedupeDockAndDurableState() async throws {
        let (json, image) = try fixture(); let dir = try directory()
        var downloads = 0; var calls: [[String]] = []
        let engine = try WallpaperEngine(directory: dir, fetch: { url, _ in
            if url == WallpaperEngine.endpoint { return json }; downloads += 1; return image
        }, set: { file, screens in XCTAssertEqual(try Data(contentsOf: file), image); calls.append(screens) })
        try await engine.refresh(screens: ["internal"], now: now)
        try await engine.refresh(screens: ["internal"], now: now)
        try await engine.refresh(screens: ["internal", "external"], now: now)
        XCTAssertEqual(downloads, 1); XCTAssertEqual(calls, [["internal"], ["external"]])
        let restored = try WallpaperEngine(directory: dir, fetch: { _, _ in throw WallpaperError.http }, set: { _, _ in XCTFail() })
        XCTAssertEqual(restored.current, engine.current)
        engine.paused = true
        try await engine.refresh(screens: ["other"], now: now)
        XCTAssertEqual(calls.count, 2)
    }
    func testFailuresPreserveLastGoodAndNeverApplyInvalidData() async throws {
        let (json, image) = try fixture(); let dir = try directory()
        var bad = false; var calls = 0
        let engine = try WallpaperEngine(directory: dir, fetch: { url, _ in
            if bad { throw WallpaperError.http }; return url == WallpaperEngine.endpoint ? json : image
        }, set: { _, _ in calls += 1 })
        try await engine.refresh(screens: ["one"], now: now)
        let state = try Data(contentsOf: dir.appendingPathComponent("last-good.json"))
        bad = true
        do { try await engine.refresh(screens: ["one"], now: now); XCTFail() } catch {}
        XCTAssertEqual(try Data(contentsOf: dir.appendingPathComponent("last-good.json")), state)
        XCTAssertEqual(calls, 1)
        let invalid = try WallpaperEngine(directory: directory(), fetch: { url, _ in url == WallpaperEngine.endpoint ? json : Data("not JPEG".utf8) }, set: { _, _ in XCTFail() })
        do { try await invalid.refresh(screens: ["one"], now: now); XCTFail() } catch {}
        XCTAssertNil(invalid.current)
    }
    func testSetterFailureDoesNotCommitAndRetryUsesCachedOriginal() async throws {
        let (json, image) = try fixture(); let dir = try directory()
        var fail = true; var downloads = 0
        let engine = try WallpaperEngine(directory: dir, fetch: { url, _ in
            if url == WallpaperEngine.endpoint { return json }; downloads += 1; return image
        }, set: { _, _ in if fail { throw WallpaperError.http } })
        do { try await engine.refresh(screens: ["one", "two"], now: now); XCTFail() } catch {}
        XCTAssertNil(engine.current)
        XCTAssertFalse(FileManager.default.fileExists(atPath: dir.appendingPathComponent("last-good.json").path))
        fail = false; try await engine.refresh(screens: ["one", "two"], now: now)
        XCTAssertNotNil(engine.current); XCTAssertEqual(downloads, 1)
    }
    func testManifestSecurityAndImageIntegrity() throws {
        let (json, image) = try fixture()
        let manifest = try JSONDecoder().decode(Manifest.self, from: json)
        try manifest.validate(now: now); try manifest.validateImage(image)
        XCTAssertThrowsError(try manifest.validate(now: now.addingTimeInterval(86400)))
        var changed = image; changed[changed.count / 2] ^= 1
        XCTAssertThrowsError(try manifest.validateImage(changed))
        for (key, value) in [("imageUrl", "https://example.com/image.jpg"), ("detailUrl", "file:///tmp/x"), ("id", "../../x"), ("revision", "BAD")] {
            var object = try JSONSerialization.jsonObject(with: json) as! [String: Any]; object[key] = value
            let m = try JSONDecoder().decode(Manifest.self, from: JSONSerialization.data(withJSONObject: object))
            XCTAssertThrowsError(try m.validate(now: now))
        }
    }
    func testOfflineDockingUsesOnlyValidatedLastGood() async throws {
        let (json, image) = try fixture(); let dir = try directory()
        let initial = try WallpaperEngine(directory: dir, fetch: { url, _ in url == WallpaperEngine.endpoint ? json : image }, set: { _, _ in })
        try await initial.refresh(screens: ["internal"], now: now)
        var calls: [[String]] = []
        let restored = try WallpaperEngine(directory: dir, fetch: { _, _ in throw WallpaperError.http }, set: { _, screens in calls.append(screens) })
        try restored.restoreToNewScreens(["internal", "docked"])
        try restored.restoreToNewScreens(["internal", "docked"])
        XCTAssertEqual(calls, [["internal", "docked"]])
        let file = dir.appendingPathComponent(restored.current!.revision + ".jpg")
        try Data("corrupted".utf8).write(to: file)
        XCTAssertThrowsError(try restored.restoreToNewScreens(["new-display"]))
        let corruptBoot = try WallpaperEngine(directory: dir, set: { _, _ in XCTFail() })
        XCTAssertNil(corruptBoot.current)
    }
    func testCorruptedCacheIsRedownloadedAndForceReapplies() async throws {
        let (json, image) = try fixture(); let dir = try directory()
        var downloads = 0; var calls = 0
        let engine = try WallpaperEngine(directory: dir, fetch: { url, _ in
            if url == WallpaperEngine.endpoint { return json }; downloads += 1; return image
        }, set: { _, _ in calls += 1 })
        try await engine.refresh(screens: ["one"], now: now)
        try Data("corrupted".utf8).write(to: dir.appendingPathComponent(engine.current!.revision + ".jpg"))
        try await engine.refresh(screens: ["one"], now: now, force: true)
        XCTAssertEqual(downloads, 2); XCTAssertEqual(calls, 2)
    }
    func testDownloadCrossingParisMidnightCannotApplyYesterday() async throws {
        let (json, image) = try fixture()
        var date = ISO8601DateFormatter().date(from: "2026-12-11T22:59:59Z")!
        let engine = try WallpaperEngine(directory: directory(), fetch: { url, _ in
            if url == WallpaperEngine.endpoint { return json }
            date = date.addingTimeInterval(2)
            return image
        }, clock: { date }, set: { _, _ in XCTFail() })
        do { try await engine.refresh(screens: ["one"]); XCTFail() } catch {}
        XCTAssertNil(engine.current)
    }
    func testTransportRejectsHTTPRedirectAndUnboundedBodies() async throws {
        func read(_ path: String, limit: Int) async throws -> Data {
            let config = URLSessionConfiguration.ephemeral
            config.protocolClasses = [FixtureProtocol.self]
            return try await HTTP.read(URL(string: "https://fixture.invalid/" + path)!, limit: limit, configuration: config)
        }
        let valid = try await read("ok", limit: 3)
        XCTAssertEqual(valid, Data("yes".utf8))
        for path in ["status", "redirect", "length", "stream"] {
            do { _ = try await read(path, limit: 3); XCTFail("Accepted " + path) } catch {}
        }
    }
    func testParisMidnightAndDST() {
        let f = ISO8601DateFormatter()
        XCTAssertEqual(ParisClock.day(f.date(from: "2026-12-11T23:00:00Z")!), "2026-12-12")
        XCTAssertEqual(ParisClock.nextDay(f.date(from: "2026-03-28T23:00:00Z")!).timeIntervalSince(f.date(from: "2026-03-28T23:00:00Z")!), 23 * 3600)
        XCTAssertEqual(ParisClock.nextDay(f.date(from: "2026-10-24T22:00:00Z")!).timeIntervalSince(f.date(from: "2026-10-24T22:00:00Z")!), 25 * 3600)
    }
    func testConcurrentRefreshIsCoalescedAndPauseDuringFetchPreventsSetter() async throws {
        let (json, image) = try fixture(); var fetches = 0
        let engine = try WallpaperEngine(directory: directory(), fetch: { url, _ in
            fetches += 1; try await Task.sleep(nanoseconds: 20_000_000)
            return url == WallpaperEngine.endpoint ? json : image
        }, set: { _, _ in XCTFail() })
        let first = Task { try await engine.refresh(screens: ["one"], now: now) }
        await Task.yield()
        try await engine.refresh(screens: ["one"], now: now)
        engine.paused = true
        try await first.value
        XCTAssertEqual(fetches, 1); XCTAssertNil(engine.current)
    }
}

private final class FixtureProtocol: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        let path = request.url!.lastPathComponent
        let url = path == "redirect" ? URL(string: "https://other.invalid/")! : request.url!
        let headers = path == "length" ? ["Content-Length": "500"] : [:]
        let response = HTTPURLResponse(url: url, statusCode: path == "status" ? 503 : 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: path == "stream" ? Data(repeating: 1, count: 100) : Data("yes".utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}
