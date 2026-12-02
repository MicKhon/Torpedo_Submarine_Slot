import WebKit

@MainActor
final class GameSessionBridge: NSObject, WKScriptMessageHandlerWithReply {
    static let shared = GameSessionBridge()

    private let saveKey = "torpedo.session.v1"
    private let views = NSHashTable<WKWebView>.weakObjects()
    private var revision = 0
    private lazy var saved = UserDefaults.standard.string(forKey: saveKey)
        ?? UserDefaults.standard.string(forKey: "sonar.session.v1")

    func configure(_ configuration: WKWebViewConfiguration) {
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "gameSession")
    }

    func register(_ webView: WKWebView) {
        views.add(webView)
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard message.frameInfo.isMainFrame,
              let url = message.frameInfo.request.url,
              url.scheme == "http", url.host == "127.0.0.1", url.port == BayServer.shared?.port,
              ["/index.html", "/sonar.html"].contains(url.path),
              let command = message.body as? [String: Any] else {
            replyHandler(nil, "Spielseite nicht verfügbar.")
            return
        }
        switch command["action"] as? String {
        case "read":
            replyHandler(["revision": revision, "saved": saved ?? ""], nil)
        case "write":
            guard let expected = command["revision"] as? Int,
                  let value = command["state"] as? String, value.utf8.count < 4096 else {
                replyHandler(nil, "Ungültiger Spielstand.")
                return
            }
            guard expected == revision else {
                replyHandler(false, nil)
                return
            }
            saved = value
            revision += 1
            UserDefaults.standard.set(value, forKey: saveKey)
            replyHandler(true, nil)
            for webView in views.allObjects where webView !== message.webView {
                webView.evaluateJavaScript("window.dispatchEvent(new Event('torpedo-session'));", completionHandler: nil)
            }
        default:
            replyHandler(nil, "Unbekannter Spielbefehl.")
        }
    }
}
