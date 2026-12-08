import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?
    private var startupWatchdogAttached = false
    private var initialLoadCompleted = false
    private var loadingObservation: NSKeyValueObservation?
    private var showOverlayWorkItem: DispatchWorkItem?
    private var timeoutWorkItem: DispatchWorkItem?
    private weak var startupOverlayView: UIView?

    private let darkBackground = UIColor(red: 10/255.0, green: 15/255.0, blue: 36/255.0, alpha: 1.0)

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
        window?.backgroundColor = darkBackground
        attachStartupWatchdogIfNeeded()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        attachStartupWatchdogIfNeeded()
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    private func attachStartupWatchdogIfNeeded() {
        guard !startupWatchdogAttached,
              let bridgeVC = window?.rootViewController as? CAPBridgeViewController,
              let webView = bridgeVC.webView else {
            return
        }

        startupWatchdogAttached = true
        bridgeVC.view.backgroundColor = darkBackground
        webView.backgroundColor = darkBackground
        webView.isOpaque = false
        webView.scrollView.backgroundColor = darkBackground

        loadingObservation = webView.observe(\.isLoading, options: [.new, .initial]) { [weak self, weak webView] _, change in
            guard let self = self, let webView = webView else { return }
            DispatchQueue.main.async {
                let isLoading = change.newValue ?? webView.isLoading
                let currentURL = webView.url?.absoluteString ?? ""
                if !isLoading && !currentURL.isEmpty {
                    self.completeInitialStartup()
                }
            }
        }

        let showWork = DispatchWorkItem { [weak self, weak bridgeVC, weak webView] in
            guard let self = self,
                  !self.initialLoadCompleted,
                  let bridgeVC = bridgeVC,
                  let webView = webView,
                  webView.isLoading else { return }
            self.presentStartupOverlay(in: bridgeVC.view)
        }
        showOverlayWorkItem = showWork
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5, execute: showWork)

        let timeoutWork = DispatchWorkItem { [weak self, weak webView] in
            guard let self = self,
                  !self.initialLoadCompleted,
                  let webView = webView else { return }

            let currentURL = webView.url?.absoluteString ?? ""
            if currentURL.contains("offline-retry.html") {
                self.completeInitialStartup()
                return
            }

            if webView.isLoading || currentURL.isEmpty {
                NSLog("[ImpactoEdu] Watchdog iOS (12s): carregamento inicial travado, abrindo offline-retry.html")
                webView.stopLoading()
                if let retryURL = Bundle.main.url(forResource: "offline-retry", withExtension: "html", subdirectory: "public") {
                    webView.loadFileURL(retryURL, allowingReadAccessTo: retryURL.deletingLastPathComponent())
                }
                self.completeInitialStartup()
            }
        }
        timeoutWorkItem = timeoutWork
        DispatchQueue.main.asyncAfter(deadline: .now() + 12.0, execute: timeoutWork)
    }

    private func presentStartupOverlay(in container: UIView) {
        if startupOverlayView != nil { return }

        let overlay = UIView(frame: container.bounds)
        overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        overlay.backgroundColor = darkBackground
        overlay.alpha = 0

        let stack = UIStackView()
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false

        let indicator = UIActivityIndicatorView(style: .large)
        indicator.color = UIColor(red: 96/255.0, green: 165/255.0, blue: 250/255.0, alpha: 1.0)
        indicator.startAnimating()

        let label = UILabel()
        label.text = "Conectando ao Impacto Edu..."
        label.textColor = UIColor(red: 148/255.0, green: 163/255.0, blue: 184/255.0, alpha: 1.0)
        label.font = UIFont.systemFont(ofSize: 15, weight: .medium)
        label.textAlignment = .center

        stack.addArrangedSubview(indicator)
        stack.addArrangedSubview(label)
        overlay.addSubview(stack)

        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: overlay.centerYAnchor)
        ])

        container.addSubview(overlay)
        startupOverlayView = overlay

        UIView.animate(withDuration: 0.25) {
            overlay.alpha = 1
        }
    }

    private func completeInitialStartup() {
        guard !initialLoadCompleted else { return }
        initialLoadCompleted = true
        showOverlayWorkItem?.cancel()
        showOverlayWorkItem = nil
        timeoutWorkItem?.cancel()
        timeoutWorkItem = nil
        loadingObservation?.invalidate()
        loadingObservation = nil

        if let overlay = startupOverlayView {
            UIView.animate(withDuration: 0.25, animations: {
                overlay.alpha = 0
            }, completion: { _ in
                overlay.removeFromSuperview()
            })
            startupOverlayView = nil
        }
    }
}
