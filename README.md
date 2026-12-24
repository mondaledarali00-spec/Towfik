# Towfik Youtube

Gold "liquid glass" build of the Towfik Youtube app.

## Download
- `TowfikYoutube-4.0.0.apk` (Android 7.0+ / minSdk 24)

## Install
1. Uninstall any old LiTube/Towfik Youtube first (new signing key).
2. Allow "Install unknown apps" for your file manager/browser.
3. Open the APK and install.

SHA-256: `69b36456dcba590383e0a695037c29c82c4ef5cddbec0310f434a99f94d3505c`

## Push notifications

[`push-server/`](push-server/) — API-key protected push notification server (FCM) that can
notify any device with the app installed (Android / iOS / web).

```bash
cd push-server && npm install && npm run genkey && cp .env.example .env
# edit .env: set API_KEYS=<your key> and DRY_RUN=1, then:
npm start
```

Includes ready-to-copy integration code for Android (Kotlin), iOS (Swift) and Web (JS)
in [`push-server/integrations/`](push-server/integrations/). See
[`push-server/README.md`](push-server/README.md) for the full API reference.
