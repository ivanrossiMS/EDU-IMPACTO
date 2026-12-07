import UIKit
import Capacitor
import Security
import WebKit

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?
    private var startupWatchdogAttached = false
    private var initialLoadCompleted = false
    private var loadingObservation: NSKeyValueObservation?
    private var showOverlayWorkItem: DispatchWorkItem?
    private var timeoutWorkItem: DispatchWorkItem?
    private weak var startupOverlayView: UIView?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // 1. Limpeza de resíduos de segurança em caso de nova instalação ou reinstalação pós-exclusão
        clearKeychainOnFreshInstall()

        // 2. Garantir fundo escuro (#0A0F24) na janela e na WKWebView para eliminar qualquer flash branco na inicialização
        let darkBackground = UIColor(red: 10/255.0, green: 15/255.0, blue: 36/255.0, alpha: 1.0)
        window?.backgroundColor = darkBackground
        attachStartupWatchdogIfNeeded(darkBackground: darkBackground)
        return true
    }

    private func attachStartupWatchdogIfNeeded(darkBackground: UIColor) {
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

        // Observa o estado de carregamento da WKWebView sem interferir no WKNavigationDelegate do Capacitor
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

        // Após 2.5s (quando o SplashScreen começa a fechar), exibe feedback visual caso a rede ainda esteja conectando
        let showWork = DispatchWorkItem { [weak self, weak bridgeVC, weak webView] in
            guard let self = self,
                  !self.initialLoadCompleted,
                  let bridgeVC = bridgeVC,
                  let webView = webView,
                  webView.isLoading else { return }
            self.presentStartupOverlay(in: bridgeVC.view, backgroundColor: darkBackground)
        }
        showOverlayWorkItem = showWork
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5, execute: showWork)

        // Watchdog de 12s: evita esperar o timeout padrão de 60s da WKWebView em redes instáveis / Modo Avião + Wi-Fi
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

    private func presentStartupOverlay(in container: UIView, backgroundColor: UIColor) {
        if startupOverlayView != nil { return }

        let overlay = UIView(frame: container.bounds)
        overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        overlay.backgroundColor = backgroundColor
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

    /**
     * Limpa o Keychain residual caso seja uma primeira instalação ou reinstalação após o app ter sido deletado.
     * Preserva intacto o Keychain se for uma atualização de versão ou se o app já tiver rodado neste dispositivo.
     */
    private func clearKeychainOnFreshInstall() {
        let defaults = UserDefaults.standard
        let hasRunBeforeKey = "hasRunBefore"
        let hasRunBefore = defaults.bool(forKey: hasRunBeforeKey)

        if !hasRunBefore {
            // Verifica se é uma atualização de versão anterior que já continha dados salvos no UserDefaults
            let existingKeys = defaults.dictionaryRepresentation().keys
            let hasExistingAppData = existingKeys.contains { key in
                key.hasPrefix("CapacitorStorage.") || key.hasPrefix("edu_") || key.hasPrefix("edu-")
            }

            // Se NÃO existem dados prévios no UserDefaults, trata-se de uma instalação limpa (ou reinstalação pós-delete)
            if !hasExistingAppData {
                NSLog("[ImpactoEdu] Fresh install ou reinstalação detectada. Limpando Keychain residual...")
                let secClasses: [CFString] = [
                    kSecClassGenericPassword,
                    kSecClassInternetPassword,
                    kSecClassCertificate,
                    kSecClassKey,
                    kSecClassIdentity
                ]
                for secClass in secClasses {
                    let query: [String: Any] = [kSecClass as String: secClass]
                    SecItemDelete(query as CFDictionary)
                }
            } else {
                NSLog("[ImpactoEdu] Atualização de versão existente detectada. Preservando credenciais no Keychain.")
            }

            defaults.set(true, forKey: hasRunBeforeKey)
            defaults.synchronize()
        }
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        let darkBackground = UIColor(red: 10/255.0, green: 15/255.0, blue: 36/255.0, alpha: 1.0)
        attachStartupWatchdogIfNeeded(darkBackground: darkBackground)
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

/**
 * NativeSettingsPlugin — Plugin Capacitor para abertura dos Ajustes do iOS.
 * Permite ao app abrir diretamente os Ajustes do Impacto Edu sem intermediários em inglês.
 */
@objc(NativeSettingsPlugin)
public class NativeSettingsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeSettingsPlugin"
    public let jsName = "NativeSettings"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("Cannot create settings URL")
                return
            }
            if UIApplication.shared.canOpenURL(url) {
                UIApplication.shared.open(url, options: [:]) { success in
                    if success {
                        call.resolve(["opened": true])
                    } else {
                        call.reject("Failed to open settings")
                    }
                }
            } else {
                call.reject("Cannot open settings URL")
            }
        }
    }
}

