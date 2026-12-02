import AppKit
import WebKit

final class SonarPanel: NSViewController, WKNavigationDelegate {
    static let size = NSSize(width: 340, height: 474)

    private let bridge: Bridge

    init(openGame: @escaping () -> Void, quit: @escaping () -> Void) {
        bridge = Bridge(openGame: openGame, quit: quit)
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override func loadView() {
        guard let server = BayServer.shared else {
            showError()
            return
        }

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let scripts = configuration.userContentController
        scripts.add(bridge, name: "sonar")
        GameSessionBridge.shared.configure(configuration)

        let webView = WKWebView(frame: NSRect(origin: .zero, size: Self.size), configuration: configuration)
        webView.underPageBackgroundColor = NSColor(srgbRed: 0.035, green: 0.075, blue: 0.10, alpha: 1)
        GameSessionBridge.shared.register(webView)
        webView.navigationDelegate = self
        view = webView
        webView.load(URLRequest(url: URL(string: "http://127.0.0.1:\(server.port)/sonar.html")!))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, let server = BayServer.shared,
              action.targetFrame?.isMainFrame == true,
              url.scheme == "http", url.host == "127.0.0.1", url.port == server.port,
              url.path == "/sonar.html" else { return .cancel }
        return .allow
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showError()
    }

    private func showError() {
        let stack = NSStackView(views: [
            NSTextField(labelWithString: "Sonar nicht verfügbar."),
            NSButton(title: "Hauptfenster öffnen", target: self, action: #selector(openGame)),
            NSButton(title: "Beenden", target: self, action: #selector(quitGame)),
        ])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false

        let fallback = NSView(frame: NSRect(origin: .zero, size: Self.size))
        fallback.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: fallback.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: fallback.centerYAnchor),
        ])
        view = fallback
    }

    @objc private func openGame() { bridge.openGame() }
    @objc private func quitGame() { bridge.quit() }

    private final class Bridge: NSObject, WKScriptMessageHandler {
        let openGame: () -> Void
        let quit: () -> Void

        init(openGame: @escaping () -> Void, quit: @escaping () -> Void) {
            self.openGame = openGame
            self.quit = quit
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, let command = message.body as? [String: String] else { return }
            switch command["action"] {
            case "open": openGame()
            case "quit": quit()
            default: break
            }
        }
    }
}
