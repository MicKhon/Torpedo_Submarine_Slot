import AppKit
import SwiftUI

@main
@MainActor
enum TorpedoBayApp {
    static func main() {
        let application = NSApplication.shared
        let delegate = BayDelegate()
        application.delegate = delegate
        withExtendedLifetime(delegate) {
            application.run()
        }
    }
}

@MainActor
final class BayDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private let popover = NSPopover()
    private var gameWindow: NSWindow?

    func applicationDidFinishLaunching(_ notification: Notification) {
        configureMenu()
        popover.behavior = .transient
        popover.contentSize = SonarPanel.size

        let button = statusItem.button
        button?.image = NSImage(systemSymbolName: "scope", accessibilityDescription: "Torpedo x Strike – Sonar")
        button?.toolTip = "Torpedo x Strike – Sonar"
        button?.target = self
        button?.action = #selector(toggleSonar)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if gameWindow == nil {
            showSonar()
            if !popover.isShown { openGame() }
        } else {
            openGame()
        }
        return false
    }

    @objc private func toggleSonar() {
        if popover.isShown {
            popover.close()
        } else {
            showSonar()
        }
    }

    private func showSonar() {
        guard let button = statusItem.button, button.window != nil else { return }
        if popover.contentViewController == nil {
            popover.contentViewController = SonarPanel(
                openGame: { [weak self] in self?.openGame() },
                quit: { NSApp.terminate(nil) }
            )
        }
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
    }

    @objc private func openGame() {
        popover.close()
        if gameWindow == nil {
            let window = NSWindow(
                contentRect: NSRect(x: 0, y: 0, width: 1280, height: 800),
                styleMask: [.titled, .closable, .miniaturizable, .resizable],
                backing: .buffered, defer: false
            )
            window.title = "Torpedo x Strike"
            window.appearance = NSAppearance(named: .darkAqua)
            window.contentMinSize = NSSize(width: 1100, height: 700)
            window.contentView = NSHostingView(rootView: StageHost().preferredColorScheme(.dark))
            window.collectionBehavior.insert(.moveToActiveSpace)
            window.isReleasedWhenClosed = false
            window.delegate = self
            window.center()
            gameWindow = window
        }
        NSApp.setActivationPolicy(.regular)
        NSApp.activate()
        gameWindow?.deminiaturize(nil)
        gameWindow?.makeKeyAndOrderFront(nil)
    }

    func windowWillClose(_ notification: Notification) {
        gameWindow = nil
        NSApp.setActivationPolicy(.accessory)
    }

    private func configureMenu() {
        let mainMenu = NSMenu()
        let app = NSMenuItem()
        let game = NSMenu(title: "Torpedo x Strike")
        let open = game.addItem(withTitle: "Hauptfenster öffnen", action: #selector(openGame), keyEquivalent: "n")
        open.target = self
        game.addItem(.separator())
        game.addItem(withTitle: "Torpedo x Strike beenden", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        app.submenu = game
        mainMenu.addItem(app)

        let windowItem = NSMenuItem()
        let window = NSMenu(title: "Fenster")
        window.addItem(withTitle: "Fenster schließen", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowItem.submenu = window
        mainMenu.addItem(windowItem)
        NSApp.mainMenu = mainMenu
    }
}
