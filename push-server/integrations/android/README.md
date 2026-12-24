# Android integration

Two files are provided:

| File | Purpose |
|------|---------|
| `PushClient.kt` | Registers the device's FCM token with push-server (and unregisters on logout) |
| `PushMessagingService.kt` | Receives pushes and shows a notification; re-registers on token refresh |

## 1. Gradle dependencies (`app/build.gradle.kts`)

```kotlin
plugins {
    id("com.google.gms.google-services")   // Firebase plugin
}

dependencies {
    implementation(platform("com.google.firebase:firebase-bom:33.5.1"))
    implementation("com.google.firebase:firebase-messaging")
    implementation("androidx.core:core-ktx")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
```

Also drop your `google-services.json` (from the Firebase console) into `app/`.

## 2. Manifest

```xml
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

<application ...>
    <service
        android:name="com.towfik.youtube.push.PushMessagingService"
        android:exported="false">
        <intent-filter>
            <action android:name="com.google.firebase.MESSAGING_EVENT" />
        </intent-filter>
    </service>
</application>
```

## 3. Register on app start

```kotlin
// e.g. in MainActivity.onCreate()
PushClient.register(this, userId = "user-42", tags = listOf("android-users"))
```

On Android 13+ also request the notification permission at runtime:

```kotlin
if (Build.VERSION.SDK_INT >= 33) {
    registerForActivityResult(ActivityResultContracts.RequestPermission()) { }
        .launch(Manifest.permission.POST_NOTIFICATIONS)
}
```

## 4. Send a push to this device

```bash
curl -X POST http://localhost:3000/api/v1/notifications/send \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_API_KEY" \
  -d '{
    "to": { "type": "all" },
    "title": "Towfik Youtube",
    "body": "New video is live!"
  }'
```
