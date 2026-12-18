import AppKit
import ServiceManagement
import Network
import ToilesCore

@MainActor final class AppDelegate: NSObject, NSApplicationDelegate {
    private var item: NSStatusItem!
    private var engine: WallpaperEngine!
    private var timer: Timer?
    private var task: Task<Void, Never>?
    private var pendingRefresh = false
    private var retry = 0
    private var retryDay = ""
    private var message = "Waiting for today’s painting"
    private let network = NWPathMonitor()
    private var online = false
    private var pause: Bool { UserDefaults.standard.bool(forKey: "paused") }
    private var screens: [String] { NSScreen.screens.map(Self.screenID) }
    private static func screenID(_ screen: NSScreen) -> String {
        String(describing: screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] ?? "unknown")
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("dev.gaby.Toiles")
            engine = try WallpaperEngine(directory: directory) { file, targets in
                let connected = NSScreen.screens
                guard Set(targets).isSubset(of: Set(connected.map(Self.screenID))) else { throw WallpaperError.http }
                var failure: Error?
                for screen in connected where targets.contains(Self.screenID(screen)) {
                    do {
                        try NSWorkspace.shared.setDesktopImageURL(file, for: screen, options: [
                            .imageScaling: NSImageScaling.scaleProportionallyUpOrDown.rawValue,
                            .allowClipping: true
                        ])
                    } catch { failure = error }
                }
                if let failure { throw failure }
            }
        } catch { NSApp.terminate(nil); return }
        engine.paused = pause
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        let mark = Bundle.main.url(forResource: "trame-template", withExtension: "pdf").flatMap(NSImage.init(contentsOf:))
        mark?.size = NSSize(width: 19, height: 19)
        mark?.isTemplate = true
        mark?.accessibilityDescription = "Toiles"
        item.button?.image = mark ?? NSImage(systemSymbolName: "photo.artframe", accessibilityDescription: "Toiles")
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(wake), name: NSWorkspace.didWakeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(displays), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(wake), name: NSNotification.Name.NSSystemClockDidChange, object: nil)
        network.pathUpdateHandler = { [weak self] path in
            Task { @MainActor in
                guard let self else { return }
                let available = path.status == .satisfied
                if available && !self.online { self.retry = 0; self.refresh() }
                self.online = available
            }
        }
        network.start(queue: DispatchQueue(label: "Toiles.network"))
        render(); refresh()
    }

    private static func creditItem(_ attribution: String) -> NSMenuItem {
        let row = NSView(frame: NSRect(x: 0, y: 0, width: 258, height: 36))
        let label = NSTextField(wrappingLabelWithString: attribution)
        label.frame = NSRect(x: 14, y: 3, width: 230, height: 30)
        label.font = .menuFont(ofSize: 11)
        label.textColor = .secondaryLabelColor
        label.maximumNumberOfLines = 2
        label.lineBreakMode = .byWordWrapping
        label.cell?.truncatesLastVisibleLine = true
        label.setAccessibilityLabel(attribution)
        row.addSubview(label)
        row.toolTip = attribution

        let item = NSMenuItem(title: "", action: nil, keyEquivalent: "")
        item.view = row
        item.toolTip = attribution
        item.isEnabled = false
        return item
    }

    private func render() {
        let menu = NSMenu(); menu.autoenablesItems = false
        let status = NSMenuItem(title: pause ? "Paused" : message, action: nil, keyEquivalent: "")
        status.isEnabled = false; menu.addItem(status)
        if let art = engine.current {
            menu.addItem(NSMenuItem(title: String(art.title.prefix(70)), action: #selector(details), keyEquivalent: ""))
            menu.addItem(Self.creditItem(art.attribution))
            menu.addItem(NSMenuItem(title: "Artwork Details…", action: #selector(details), keyEquivalent: ""))
        }
        menu.addItem(.separator())
        let refresh = NSMenuItem(title: "Refresh Now", action: #selector(manualRefresh), keyEquivalent: "r")
        refresh.isEnabled = !pause && task == nil; menu.addItem(refresh)
        menu.addItem(NSMenuItem(title: pause ? "Resume" : "Pause", action: #selector(togglePause), keyEquivalent: ""))
        let login = NSMenuItem(title: "Launch at Login", action: #selector(toggleLogin), keyEquivalent: "")
        login.state = SMAppService.mainApp.status == .enabled ? .on : .off; menu.addItem(login)
        if SMAppService.mainApp.status == .requiresApproval {
            menu.addItem(NSMenuItem(title: "Approve Login Item in Settings…", action: #selector(loginSettings), keyEquivalent: ""))
        }
        let updates = NSMenuItem(title: "App updates: development build (manual)", action: nil, keyEquivalent: "")
        updates.isEnabled = false; menu.addItem(updates)
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit Toiles", action: #selector(quit), keyEquivalent: "q"))
        for entry in menu.items { entry.target = self }
        item.menu = menu
    }

    private func schedule(after delay: TimeInterval? = nil) {
        timer?.invalidate()
        let untilMidnight = max(1, ParisClock.nextDay(Date()).timeIntervalSinceNow + 2)
        let interval = min(delay ?? untilMidnight, untilMidnight)
        timer = Timer.scheduledTimer(withTimeInterval: interval, repeats: false) { [weak self] _ in
            Task { @MainActor in self?.refresh() }
        }
    }
    private func refresh(force: Bool = false) {
        guard !pause else { render(); return }
        guard task == nil else { pendingRefresh = true; return }
        let day = ParisClock.day(Date())
        if retryDay != day { retryDay = day; retry = 0 }
        task = Task { @MainActor in
            defer {
                task = nil
                if pendingRefresh && !pause { pendingRefresh = false; schedule(after: 1) }
                render()
            }
            do {
                try await engine.refresh(screens: screens, force: force)
                retry = 0
                message = "Updated for \(engine.current?.date ?? ParisClock.day(Date()))"
                schedule()
            } catch {
                message = "Couldn’t refresh — keeping last wallpaper"
                do { try engine.restoreToNewScreens(screens) }
                catch { message = "Couldn’t restore wallpaper on a connected display" }
                let delays: [TimeInterval] = [15, 60, 300, 1800, 7200]
                if retry < delays.count { schedule(after: delays[retry]); retry += 1 }
                else { schedule() }
            }
        }
        render()
    }
    @objc private func manualRefresh() { retry = 0; refresh(force: true) }
    @objc private func wake() { retry = 0; refresh() }
    @objc private func displays() { engine.displaysChanged(); retry = 0; refresh() }
    @objc private func togglePause() {
        UserDefaults.standard.set(!pause, forKey: "paused"); engine.paused = pause
        if pause { timer?.invalidate(); task?.cancel() } else { retry = 0; refresh() }
        render()
    }
    @objc private func details() { if let url = engine.current?.detailUrl { NSWorkspace.shared.open(url) } }
    @objc private func toggleLogin() {
        do {
            if SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() }
            else { try SMAppService.mainApp.register() }
        } catch { message = "Login item change failed; check System Settings" }
        render()
    }
    @objc private func loginSettings() { SMAppService.openSystemSettingsLoginItems() }
    @objc private func quit() { NSApp.terminate(nil) }
    func applicationWillTerminate(_ notification: Notification) { task?.cancel(); network.cancel() }
}

// This mode exercises the packaged executable without opening a menu, writing
// preferences, registering login items, or touching the real wallpaper API.
@MainActor func fixtureSmoke(_ fixture: URL) async throws {
    let manifestData = try Data(contentsOf: fixture.appendingPathComponent("manifest.json"))
    let image = try Data(contentsOf: fixture.appendingPathComponent("original.jpg"))
    let manifest = try JSONDecoder().decode(Manifest.self, from: manifestData)
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: directory) }
    var calls = 0
    let engine = try WallpaperEngine(directory: directory, fetch: { url, _ in url == WallpaperEngine.endpoint ? manifestData : image }) { file, screens in
        guard file.isFileURL, screens == ["fixture-display"] else { throw WallpaperError.invalidImage }
        calls += 1
    }
    guard let date = ISO8601DateFormatter().date(from: manifest.date + "T12:00:00Z") else { throw WallpaperError.invalidManifest }
    try await engine.refresh(screens: ["fixture-display"], now: date)
    try await engine.refresh(screens: ["fixture-display"], now: date)
    guard calls == 1, engine.current == manifest else { throw WallpaperError.invalidImage }
    print("Fixture entry-point smoke passed; wallpaper setter injected; no Mac settings changed.")
}

if CommandLine.arguments.count > 1 {
    guard CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--fixture-smoke" else {
        fputs("Usage: Toiles [--fixture-smoke FIXTURE_DIRECTORY]\n", stderr); exit(64)
    }
    do { try await fixtureSmoke(URL(fileURLWithPath: CommandLine.arguments[2])) }
    catch { fputs("Fixture smoke failed: \(error)\n", stderr); exit(1) }
} else {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let delegate = AppDelegate()
    app.delegate = delegate
    withExtendedLifetime(delegate) { app.run() }
}
