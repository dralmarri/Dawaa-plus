import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?
    static var pendingRoute: String?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        return true
    }

    // UIScene life cycle: the window, quick actions and URLs are handled in SceneDelegate.
    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }

    func applicationWillTerminate(_ application: UIApplication) {}

    static func route(forURL url: URL) -> String {
        return "/" + (url.host ?? "") + url.path
    }

    static func route(for type: String) -> String {
        switch type {
        case "add-medication": return "/medications/add"
        case "blood-pressure": return "/blood-pressure"
        case "blood-sugar":    return "/blood-sugar"
        case "appointment":    return "/appointments"
        case "today-doses":    return "/"
        default:               return "/"
        }
    }

    static func dispatchPendingRoute(window: UIWindow?) {
        guard let route = pendingRoute else { return }
        let targetWindow = window ?? UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow }) }.first
        guard let bridgeVC = targetWindow?.rootViewController as? CAPBridgeViewController,
              let webView = bridgeVC.bridge?.webView else { return }
        let escaped = route.replacingOccurrences(of: "'", with: "\\'")
        let js = "window.dispatchEvent(new CustomEvent('app-shortcut', { detail: '\(escaped)' }))"
        // Delay slightly to ensure JS listener is registered after cold launch.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
        pendingRoute = nil
    }
}
