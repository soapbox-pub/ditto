import UIKit
import WebKit
import Capacitor

class DittoBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsBackForwardNavigationGestures = true
        MainFrameBridgeGate.install(on: bridge)
    }
}

/// Stands in front of Capacitor's `bridge` script message handler and forwards
/// only messages from the main frame of the app's own origin.
///
/// A `WKScriptMessageHandler` is reachable from every frame of the web view,
/// including the cross-origin iframes Ditto embeds (webxdc apps, nsite
/// previews, link embeds). Capacitor before 8.7.0 dispatched plugin calls from
/// any of them, which let an embedded page call plugins such as secure storage.
/// Capacitor now checks the frame itself; this gate keeps that rule in the app
/// so it doesn't depend on the Capacitor version, and is stricter: only the app
/// origin, not hosts from `server.allowNavigation`. Capacitor's own injected
/// scripts are `forMainFrameOnly`, so nothing legitimate is lost.
///
/// Installed in `capacitorDidLoad()`, before the first load, under the same
/// handler name, so Capacitor's `cleanUp()` (which removes the handler by
/// name) removes it too.
final class MainFrameBridgeGate: NSObject, WKScriptMessageHandler {
    private static let handlerName = "bridge"

    private struct Origin: Equatable {
        let scheme: String
        let host: String
        let port: Int
    }

    private weak var inner: WebViewDelegationHandler?
    private let allowed: [Origin]

    private init(inner: WebViewDelegationHandler, appURLs: [URL]) {
        self.inner = inner
        self.allowed = appURLs.compactMap { url in
            guard let scheme = url.scheme?.lowercased(), let host = url.host?.lowercased(), !host.isEmpty else {
                return nil
            }
            return Origin(scheme: scheme, host: host, port: Self.port(url.port, scheme: scheme))
        }
    }

    static func install(on bridge: CAPBridgeProtocol?) {
        guard let bridge = bridge as? CapacitorBridge else { return }
        let handler = bridge.webViewDelegationHandler
        let controller = handler.contentController
        let gate = MainFrameBridgeGate(inner: handler, appURLs: [bridge.config.serverURL, bridge.config.localURL])
        controller.removeScriptMessageHandler(forName: handlerName)
        controller.add(gate, name: handlerName)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame else {
            CAPLog.print("⚡️  Dropped a bridge message from a subframe")
            return
        }
        let source = message.frameInfo.securityOrigin
        let scheme = source.protocol.lowercased()
        let origin = Origin(scheme: scheme, host: source.host.lowercased(), port: Self.port(source.port, scheme: scheme))
        guard !origin.host.isEmpty, allowed.contains(origin) else {
            CAPLog.print("⚡️  Dropped a bridge message from another origin")
            return
        }
        inner?.userContentController(userContentController, didReceive: message)
    }

    /// `WKSecurityOrigin` reports 0 for a scheme's default port and `URL`
    /// reports nil; both mean the same origin.
    private static func port(_ port: Int?, scheme: String) -> Int {
        guard let port = port, port != 0 else { return 0 }
        if (scheme == "https" && port == 443) || (scheme == "http" && port == 80) { return 0 }
        return port
    }
}
