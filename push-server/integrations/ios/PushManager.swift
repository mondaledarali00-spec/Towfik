import FirebaseMessaging
import UIKit
import UserNotifications

/// Registers this iOS device with push-server and forwards APNs/FCM tokens.
/// Call `PushManager.shared.start()` from your AppDelegate after Firebase configure.
final class PushManager: NSObject, MessagingDelegate, UNUserNotificationCenterDelegate {

    static let shared = PushManager()

    // ⚠️ Production: keep the API key on YOUR backend, not inside the app binary.
    private let baseURL = URL(string: "https://your-push-server.example.com")!
    private let apiKey = "REPLACE_WITH_YOUR_API_KEY"

    func start() {
        UNUserNotificationCenter.current().delegate = self
        Messaging.messaging().delegate = self
        UIApplication.shared.registerForRemoteNotifications()
    }

    /// Called by Firebase whenever the FCM token changes (install, rotation, etc.)
    func messaging(_ messaging: Messaging, didReceiveRegistrationToken fcmToken: String?) {
        guard let token = fcmToken else { return }
        register(token: token, platform: "ios")
    }

    private func register(token: String, platform: String, userId: String? = nil) {
        var request = URLRequest(url: baseURL.appendingPathComponent("api/v1/devices"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(apiKey, forHTTPHeaderField: "X-API-Key")

        var payload: [String: Any] = ["token": token, "platform": platform]
        if let userId { payload["user_id"] = userId }
        request.httpBody = try? JSONSerialization.data(withJSONObject: payload)

        URLSession.shared.dataTask(with: request).resume()
    }

    // Show banners while the app is foregrounded.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .badge])
    }
}
