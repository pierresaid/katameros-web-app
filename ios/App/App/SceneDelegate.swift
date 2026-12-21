import UIKit

// The app's window belongs to a scene: iOS 27 refuses to launch an app built
// with Xcode 27 that still has its window on the app delegate ("UIScene life
// cycle is required for apps built with this SDK"), which is what 5.3 did.
// UIKit loads Main.storyboard (UISceneStoryboardFile in Info.plist) into this
// window, so the bridge view controller is created once, as before.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
}
