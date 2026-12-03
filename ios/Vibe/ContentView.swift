import SwiftUI
import WebKit

/// The address of the Vibe website. The app shows it full-screen and adds Apple Health on top.
let vibeURL = URL(string: "https://mukulvij96.github.io/musicapp/")!

/// Cream "paper" colour from the website, used behind the web view.
let paperColor = UIColor(red: 0.957, green: 0.918, blue: 0.847, alpha: 1)

struct ContentView: View {
    @StateObject private var model = AppModel()

    var body: some View {
        VibeWebView(bridge: model.bridge)
            .ignoresSafeArea()
            .background(Color(paperColor))
            .preferredColorScheme(.light)
    }
}

final class AppModel: ObservableObject {
    let bridge = HealthBridge()
}

struct VibeWebView: UIViewRepresentable {
    let bridge: HealthBridge

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // keeps your Spotify and Strava logins between launches
        config.allowsInlineMediaPlayback = true
        config.applicationNameForUserAgent = "VibeApp/1.0"
        config.userContentController.add(bridge, name: "vibe")

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = paperColor
        webView.scrollView.backgroundColor = paperColor
        // The website handles the notch and home indicator itself (CSS safe-area insets).
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        let refresh = UIRefreshControl()
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.reload(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh
        context.coordinator.webView = webView

        bridge.webView = webView
        webView.load(URLRequest(url: vibeURL))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        weak var webView: WKWebView?

        @objc func reload(_ sender: UIRefreshControl) {
            webView?.reload()
            sender.endRefreshing()
        }

        // Links that open a new tab (like "View on Strava") open in Safari or the Strava app.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = navigationAction.request.url {
                UIApplication.shared.open(url)
            }
            return nil
        }

        // Non-web links (spotify:, mailto:, tel:) are handed to iOS.
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url, let scheme = url.scheme?.lowercased() else {
                decisionHandler(.allow)
                return
            }
            if ["http", "https", "about", "blob", "data"].contains(scheme) {
                decisionHandler(.allow)
            } else {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
            }
        }

        // If iOS stops the web page in the background, load it again.
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.reload()
        }
    }
}
