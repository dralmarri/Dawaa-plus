import UIKit
import Capacitor

/// UIScene life cycle (required by the current iOS SDK). Creates the window and
/// Capacitor bridge, and routes URLs and Home Screen quick actions.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = DawaaBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // Cold launch from a Home Screen quick action
        if let shortcut = connectionOptions.shortcutItem {
            AppDelegate.pendingRoute = AppDelegate.route(for: shortcut.type)
        }
        // Cold launch from a dawaaplus:// link
        if let url = connectionOptions.urlContexts.first?.url, url.scheme == "dawaaplus" {
            AppDelegate.pendingRoute = AppDelegate.route(forURL: url)
        }
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        AppDelegate.dispatchPendingRoute(window: window)
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        AppDelegate.pendingRoute = AppDelegate.route(for: shortcutItem.type)
        AppDelegate.dispatchPendingRoute(window: window)
        completionHandler(true)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        if let url = URLContexts.first?.url, url.scheme == "dawaaplus" {
            AppDelegate.pendingRoute = AppDelegate.route(forURL: url)
            AppDelegate.dispatchPendingRoute(window: window)
            return
        }
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
