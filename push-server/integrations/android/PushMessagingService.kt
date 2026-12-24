package com.towfik.youtube.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Receives pushes from Firebase Cloud Messaging.
 *
 * AndroidManifest.xml:
 * <service
 *     android:name=".push.PushMessagingService"
 *     android:exported="false">
 *     <intent-filter>
 *         <action android:name="com.google.firebase.MESSAGING_EVENT" />
 *     </intent-filter>
 * </service>
 */
class PushMessagingService : FirebaseMessagingService() {

    /** Firebase gave us a new token (rotated, app data cleared, etc.) — re-register. */
    override fun onNewToken(token: String) {
        PushClient.register(applicationContext)
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        val title = remoteMessage.notification?.title
            ?: remoteMessage.data["title"]
            ?: "Towfik Youtube"
        val body = remoteMessage.notification?.body
            ?: remoteMessage.data["body"]
            ?: return
        showNotification(title, body, remoteMessage.data)
    }

    private fun showNotification(title: String, body: String, data: Map<String, String>) {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel("default", "General", NotificationManager.IMPORTANCE_DEFAULT)
            )
        }

        // Tap → open the app, carrying any extra payload (deep link it as you like).
        val intent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            data.forEach { (k, v) -> putExtra(k, v) }
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            this, System.currentTimeMillis().toInt(), intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val notification = NotificationCompat.Builder(this, "default")
            .setSmallIcon(android.R.drawable.ic_dialog_info) // TODO: replace with @mipmap/ic_launcher
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pending)
            .build()

        nm.notify(System.currentTimeMillis().toInt(), notification)
    }
}
