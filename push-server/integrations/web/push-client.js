// Browser (web) push via Firebase Messaging — devices get an FCM web token.
// Requires: the Firebase JS SDK and your web app's config + VAPID public key.

import { initializeApp } from "firebase/app";
import { getMessaging, getToken, onMessage } from "firebase/messaging";

const BASE_URL = "https://your-push-server.example.com";
// ⚠️ A browser-visible key is extractable by any user — proxy through your
//    backend in production (app auth → your server → push-server).
const API_KEY = "REPLACE_WITH_YOUR_API_KEY";

const firebaseConfig = {
  // from Firebase console → Project settings → Your apps → Web app
  apiKey: "...",
  authDomain: "...",
  projectId: "...",
  messagingSenderId: "...",
  appId: "...",
};

const app = initializeApp(firebaseConfig);
const messaging = getMessaging(app);

/** Ask permission, get an FCM web token, register it with push-server. */
export async function enablePush(userId) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return null;

  const token = await getToken(messaging, {
    vapidKey: "YOUR_VAPID_PUBLIC_KEY", // Firebase console → Cloud Messaging → Web Push certificates
  });

  await fetch(`${BASE_URL}/api/v1/devices`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ token, platform: "web", user_id: userId ?? null, tags: ["web"] }),
  });

  // Foreground messages (browser tab open):
  onMessage(messaging, (msg) => {
    const { title, body } = msg.notification ?? {};
    if (title) new Notification(title, { body });
  });

  return token;
}

/** Send a push from the browser (testing / admin panel). */
export async function sendPush(payload) {
  const res = await fetch(`${BASE_URL}/api/v1/notifications/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify(payload),
  });
  return res.json();
}

// Example:
// await enablePush("user-42");
// await sendPush({ to: { type: "all" }, title: "Hello", body: "From the web app" });
