import AppKit
import ServiceManagement
import Network
import ToilesCore

@MainActor final class AppDelegate: NSObject, NSApplicationDelegate {
    private var item: NSStatusItem!
    private var engine: WallpaperEngine!
    private var timer: Timer?
    private var task: Task<Void, Never>?
    private var updateTask: Task<Void, Never>?
    private var updateTimer: Timer?
    private var availableUpdate: ReleaseUpdate?
    private var nextUpdateCheck: TimeInterval = 0
    private var pendingRefresh = false
    private var retry = 0
    private var retryDay = ""
    private var message: String? = "Waiting for today’s painting"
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
                if available && !self.online { self.retry = 0; self.refresh(); self.checkForAppUpdate() }
                self.online = available
            }
        }
        network.start(queue: DispatchQueue(label: "Toiles.network"))
        updateTimer = Timer.scheduledTimer(withTimeInterval: 3600, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.checkForAppUpdate() }
        }
        render(); refresh(); checkForAppUpdate()
    }

    private static func wrappedLines(_ text: String, font: NSFont, width: CGFloat = 240) -> [String] {
        func fits(_ value: String) -> Bool { (value as NSString).size(withAttributes: [.font: font]).width <= width }
        var lines: [String] = []
        var line = ""
        for word in text.split(whereSeparator: \.isWhitespace).map(String.init) {
            let next = line.isEmpty ? word : line + " " + word
            if fits(next) { line = next; continue }
            if !line.isEmpty { lines.append(line); line = "" }
            if fits(word) { line = word; continue }
            for character in word {
                let piece = line + String(character)
                if !fits(piece), !line.isEmpty { lines.append(line); line = String(character) }
                else { line = piece }
            }
        }
        if !line.isEmpty { lines.append(line) }
        return lines
    }

    private static func dayHeading(_ day: String) -> String {
        let dateFormat = DateFormatter()
        dateFormat.locale = Locale(identifier: "en_US_POSIX")
        dateFormat.timeZone = TimeZone(secondsFromGMT: 0)
        dateFormat.dateFormat = "yyyy-MM-dd"
        guard let date = dateFormat.date(from: day) else { return "Toile of the day" }
        dateFormat.dateFormat = "d"
        let ordinal = NumberFormatter()
        ordinal.locale = Locale(identifier: "en_US")
        ordinal.numberStyle = .ordinal
        guard let number = Int(dateFormat.string(from: date)),
              let formattedDay = ordinal.string(from: NSNumber(value: number)) else { return "Toile of the day" }
        dateFormat.dateFormat = "MMMM"
        let month = dateFormat.string(from: date)
        dateFormat.dateFormat = "yyyy"
        return "Toile of the day: \(month) \(formattedDay), \(dateFormat.string(from: date))"
    }

    private static func labelItem(_ title: String, secondary: Bool = false) -> NSMenuItem {
        let row = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        if secondary {
            row.attributedTitle = NSAttributedString(string: title, attributes: [
                .font: NSFont.menuFont(ofSize: 11),
                .foregroundColor: NSColor.secondaryLabelColor
            ])
        }
        row.isEnabled = false
        return row
    }

    private func render() {
        let menu = NSMenu(); menu.autoenablesItems = false
        if let art = engine.current {
            menu.addItem(Self.labelItem(Self.dayHeading(art.date)))
            for line in Self.wrappedLines(art.title, font: .menuFont(ofSize: 0)) {
                menu.addItem(Self.labelItem(line))
            }
            // Wrap the complete attribution in native rows without repeating it in tooltips.
            for line in Self.wrappedLines(art.attribution, font: .menuFont(ofSize: 11)) {
                let display = line.trimmingCharacters(in: CharacterSet.whitespaces.union(CharacterSet(charactersIn: "·")))
                if !display.isEmpty { menu.addItem(Self.labelItem(display, secondary: true)) }
            }
            menu.addItem(NSMenuItem(title: "Learn more", action: #selector(details), keyEquivalent: ""))
        }
        if let status = pause ? "Wallpaper pinned" : message { menu.addItem(Self.labelItem(status)) }
        menu.addItem(.separator())
        let refresh = NSMenuItem(title: "Refresh Now", action: #selector(manualRefresh), keyEquivalent: "r")
        refresh.isEnabled = !pause && task == nil; menu.addItem(refresh)
        menu.addItem(NSMenuItem(title: pause ? "Follow Toile of the day" : "Pin current Toile",
                                action: #selector(togglePause), keyEquivalent: ""))
        if pause {
            for line in Self.wrappedLines("Unpin this wallpaper and follow the Toile of the day again",
                                          font: .menuFont(ofSize: 11), width: 215) {
                menu.addItem(Self.labelItem(line, secondary: true))
            }
        } else {
            menu.addItem(Self.labelItem("Stop following the Toile of the day for now", secondary: true))
        }
        let login = NSMenuItem(title: "Launch at Login", action: #selector(toggleLogin), keyEquivalent: "")
        login.state = SMAppService.mainApp.status == .enabled ? .on : .off; menu.addItem(login)
        if SMAppService.mainApp.status == .requiresApproval {
            menu.addItem(NSMenuItem(title: "Approve Login Item in Settings…", action: #selector(loginSettings), keyEquivalent: ""))
        }
        if let availableUpdate {
            menu.addItem(NSMenuItem(title: "Update available: \(availableUpdate.version)…",
                                    action: #selector(openAppUpdate), keyEquivalent: ""))
        }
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
                message = nil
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
    @objc private func wake() { retry = 0; refresh(); checkForAppUpdate() }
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
    private func checkForAppUpdate() {
        guard updateTask == nil, ProcessInfo.processInfo.systemUptime >= nextUpdateCheck,
              let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String else { return }
        updateTask = Task { @MainActor in
            defer { updateTask = nil }
            // An offline/rate-limited check must not change wallpaper state or hide a known update.
            nextUpdateCheck = ProcessInfo.processInfo.systemUptime + 3600
            do {
                availableUpdate = try await ReleaseUpdate.check(installed: version)
                nextUpdateCheck = ProcessInfo.processInfo.systemUptime + 86400
                render()
            } catch {}
        }
    }
    @objc private func openAppUpdate() {
        if let availableUpdate { NSWorkspace.shared.open(availableUpdate.detailsURL) }
    }
    func applicationWillTerminate(_ notification: Notification) {
        task?.cancel(); updateTask?.cancel(); updateTimer?.invalidate(); network.cancel()
    }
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
