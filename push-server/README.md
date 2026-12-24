# push-server — Push Notification API

Send push notifications to **any device** (Android, iOS, web) that has your app installed,
protected by **API keys**. Built on Firebase Cloud Messaging (FCM).

```
Your app / your backend  ──X-API-Key──▶  push-server  ──FCM──▶  Android · iOS · Web devices
```

## Features

- 🔑 **API key auth** (`X-API-Key` or `Authorization: Bearer`) — constant-time comparison, multiple keys, per-key rate limiting
- 📱 **Register any device** — stores FCM tokens with platform, `user_id`, tags, topics
- 🎯 **Flexible targeting** — single token, token list, all devices, per user, per tag, or FCM topic
- 🧹 **Auto-cleanup** — tokens FCM reports as dead are removed automatically
- 🧪 **Dry-run mode** — test everything with zero Firebase setup
- 💾 **Zero-config storage** — JSON file by default (swap for Redis/Postgres later)
- 📦 **Ready-made SDK snippets** — Android (Kotlin), iOS (Swift), Web (JS) in `integrations/`

## Quick start (2 minutes, no Firebase needed)

```bash
cd push-server
npm install
npm run genkey            # prints a strong API key, e.g. tpk_9f3k...
cp .env.example .env      # then edit: set API_KEYS=tpk_9f3k... and DRY_RUN=1
npm start
```

Test it:

```bash
# 1. Register a device (its FCM token — any string works in dry-run)
curl -X POST http://localhost:3000/api/v1/devices \
  -H "Content-Type: application/json" \
  -H "X-API-Key: tpk_9f3k..." \
  -d '{"token":"demo-token-1","platform":"android","user_id":"user-42","tags":["beta"]}'

# 2. Send a push
curl -X POST http://localhost:3000/api/v1/notifications/send \
  -H "Content-Type: application/json" \
  -H "X-API-Key: tpk_9f3k..." \
  -d '{"to":{"type":"all"},"title":"Hello 👋","body":"It works!"}'
```

In dry-run the response comes back with `"mode":"dry-run"` and simulated message IDs.

## Going live (real pushes)

1. Go to [Firebase Console](https://console.firebase.google.com) → create a project (or use yours).
2. **Android app**: add package name, download `google-services.json` → `app/`.
   **iOS app**: add bundle id, download `GoogleService-Info.plist`.
   **Web**: register a web app → get config + VAPID key.
3. Project settings → **Service accounts** → **Generate new private key** → save as `push-server/serviceAccountKey.json`.
4. In `.env` set:
   ```env
   API_KEYS=your-real-key
   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json
   # remove DRY_RUN
   ```
5. `npm start` — logs now say `live push mode`.

## API reference

All routes below `http://localhost:3000`, all except `/health` require the API key header.

| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/health` | Liveness, mode, device count (no auth) |
| POST | `/api/v1/devices` | Register / update a device |
| GET | `/api/v1/devices` | List devices (`?platform=&user_id=&tag=&topic=`) |
| DELETE | `/api/v1/devices` | Unregister — body `{"token":"..."}` |
| DELETE | `/api/v1/devices/:token` | Unregister by (URL-encoded) token |
| POST | `/api/v1/topics/subscribe` | Subscribe device to a topic |
| POST | `/api/v1/topics/unsubscribe` | Unsubscribe device from a topic |
| POST | `/api/v1/notifications/send` | **Send a push** |
| GET | `/api/v1/stats` | Device counts by platform |

### Register a device

```jsonc
POST /api/v1/devices
{
  "token": "eXaMpLeFcmToKeN...",   // required — from FirebaseMessaging / FCM SDK
  "platform": "android",            // android | ios | web | windows | macos
  "user_id": "user-42",             // optional — enables targeting by user
  "tags": ["beta", "en"],           // optional — enables targeting by tag
  "topics": ["news"]                // optional — pre-subscribe
}
```

### Send a push

```jsonc
POST /api/v1/notifications/send
{
  "to": { "type": "all" },          // see targeting below
  "title": "Towfik Youtube",        // notification title
  "body": "New video is live!",     // notification text
  "data": { "video_id": "abc" },    // optional extras delivered to the app
  "image": "https://.../thumb.png", // optional large image
  "priority": "high",               // high (default) | normal
  "ttl_seconds": 3600,              // optional expiry
  "collapse_key": "video-news"      // optional — replaces older queued push
}
```

**Targeting (`to.type`):**

| type | value | Sends to |
|------|-------|----------|
| `token` | `"..."` | one device |
| `tokens` | `["...","..."]` | those devices |
| `topic` | `"news"` | every device subscribed to the topic |
| `all` | — | every registered device |
| `user` | `"user-42"` | devices registered with that `user_id` |
| `tag` | `"beta"` | devices carrying that tag |

**Response:**

```jsonc
{
  "ok": true,
  "mode": "live",                  // or "dry-run"
  "target": { "type": "all" },
  "requested": 3,
  "delivered": 2,
  "failed": 1,
  "dead_tokens_removed": 1,        // stale FCM tokens pruned automatically
  "results": [
    { "token": "...", "success": true, "messageId": "0:1700..." }
  ]
}
```

### Curl cheat-sheet

```bash
K="X-API-Key: YOUR_KEY"
U=http://localhost:3000

# health (no key)
curl $U/health

# register
curl -X POST $U/api/v1/devices -H "Content-Type: application/json" -H "$K" \
  -d '{"token":"TOKEN","platform":"ios","user_id":"u1"}'

# push one device
curl -X POST $U/api/v1/notifications/send -H "Content-Type: application/json" -H "$K" \
  -d '{"to":{"type":"token","value":"TOKEN"},"title":"Hi","body":"There"}'

# push a topic
curl -X POST $U/api/v1/notifications/send -H "Content-Type: application/json" -H "$K" \
  -d '{"to":{"type":"topic","value":"news"},"title":"Breaking","body":"..." }'

# list / delete
curl $U/api/v1/devices -H "$K"
curl -X DELETE $U/api/v1/devices -H "Content-Type: application/json" -H "$K" -d '{"token":"TOKEN"}'
```

## App integration

Copy the snippet for your platform from `integrations/`:

- **Android** → [`integrations/android/`](integrations/android/) — `PushClient.kt` + `PushMessagingService.kt` + gradle/manifest setup
- **iOS** → [`integrations/ios/PushManager.swift`](integrations/ios/PushManager.swift)
- **Web** → [`integrations/web/`](integrations/web/) — `push-client.js` + `sw.js`

Flow: app gets an FCM token from the SDK → `POST /api/v1/devices` → server can now target it.

## Security — please read

1. **Never ship the API key inside a public app.** Anyone can decompile an APK/IPA and steal it.
   Recommended architecture: *app → your backend (normal login auth) → push-server (API key stays server-side)*.
   The direct-key flow in `integrations/` is for testing and private builds only.
2. Serve over **HTTPS** in production (put nginx/caddy or a platform proxy in front).
3. Rotate keys: `npm run genkey`, add the new key to `API_KEYS` (comma-separated), remove the old one, restart.
4. `serviceAccountKey.json` and `.env` are git-ignored — never commit them.
5. Rate limiting is on by default (`RATE_LIMIT_PER_MIN`, 300/min per key).

## Configuration reference

| Env var | Default | Meaning |
|---------|---------|---------|
| `PORT` | `3000` | Listen port |
| `API_KEYS` | — | Comma-separated valid keys (**required**) |
| `RATE_LIMIT_PER_MIN` | `300` | Per-key request budget |
| `GOOGLE_APPLICATION_CREDENTIALS` | — | Path to Firebase service-account JSON |
| `FIREBASE_SERVICE_ACCOUNT` | — | Alternative: whole JSON on one line |
| `DRY_RUN` | off | `1` = simulate, never deliver |
| `DATA_DIR` | `./data` | Where `devices.json` lives |
| `ANDROID_CHANNEL_ID` | `default` | FCM Android notification channel |

## Development

```bash
npm run genkey        # generate a new API key
npm run smoke         # end-to-end test against a dry-run server (13 checks)
npm start             # run server
```
