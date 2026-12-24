'use strict';

// Firebase Cloud Messaging wrapper.
// - live:      real credentials configured -> real pushes
// - dry-run:   DRY_RUN=1 or no credentials  -> simulated pushes (safe for testing)

const crypto = require('crypto');

let admin = null;
let state = null; // null = not initialized yet, 'live', 'dry-run'

function isDryRunRequested() {
  const v = (process.env.DRY_RUN || '').toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

function getMode() {
  init();
  return state;
}

function init() {
  if (state) return state;

  if (isDryRunRequested()) {
    state = 'dry-run';
    console.log('[fcm] DRY_RUN=1 -> simulated pushes (no Firebase needed)');
    return state;
  }

  const saJson = process.env.FIREBASE_SERVICE_ACCOUNT;
  const saFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;

  if (!saJson && !saFile) {
    state = 'dry-run';
    console.warn('[fcm] No Firebase credentials found -> simulated pushes.');
    console.warn('[fcm] Set GOOGLE_APPLICATION_CREDENTIALS (or FIREBASE_SERVICE_ACCOUNT) in .env to send real pushes.');
    return state;
  }

  try {
    admin = require('firebase-admin');
    if (saJson) {
      admin.initializeApp({ credential: admin.credential.cert(JSON.parse(saJson)) });
    } else {
      // Uses GOOGLE_APPLICATION_CREDENTIALS file automatically.
      admin.initializeApp();
    }
    state = 'live';
    console.log('[fcm] Firebase Admin initialized -> live push mode');
  } catch (err) {
    admin = null;
    state = 'dry-run';
    console.error('[fcm] Failed to initialize Firebase, falling back to simulated pushes:', err.message);
  }
  return state;
}

function stringifyData(data) {
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    out[k] = typeof v === 'string' ? v : JSON.stringify(v);
  }
  return out;
}

function buildMessageBase({ title, body, data, image, priority, ttlSeconds, collapseKey }) {
  const notification = {};
  if (title) notification.title = String(title);
  if (body) notification.body = String(body);
  if (image) notification.image = String(image);

  const cleanData = stringifyData(data);
  const hasNotification = Object.keys(notification).length > 0;

  const message = {};
  if (hasNotification) message.notification = notification;
  if (Object.keys(cleanData).length > 0) message.data = cleanData;

  message.android = {
    priority: priority === 'normal' ? 'normal' : 'high',
    notification: {
      channelId: process.env.ANDROID_CHANNEL_ID || 'default',
    },
  };
  if (ttlSeconds != null) message.android.notification.ttl = Math.max(0, Number(ttlSeconds)) * 1000;
  if (collapseKey) message.android.collapseKey = String(collapseKey);

  message.apns = {
    payload: { aps: { sound: 'default' } },
    headers: { 'apns-priority': priority === 'normal' ? '5' : '10' },
  };

  const webNotification = {};
  if (title) webNotification.title = String(title);
  if (body) webNotification.body = String(body);
  if (image) webNotification.icon = String(image);
  if (Object.keys(webNotification).length > 0) {
    message.webpush = { notification: webNotification };
  }

  return message;
}

const DEAD_TOKEN_ERRORS = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

function dryId() {
  return 'dry-' + crypto.randomBytes(8).toString('hex');
}

async function sendToTokens(tokens, payload) {
  init();
  if (!tokens.length) return [];

  if (state !== 'live') {
    return tokens.map((token) => ({
      token,
      success: true,
      messageId: dryId(),
      simulated: true,
    }));
  }

  const base = buildMessageBase(payload);
  const results = [];

  // FCM multicast limit: 500 tokens per call
  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    const res = await admin.messaging().sendEachForMulticast({ ...base, tokens: chunk });
    res.responses.forEach((r, idx) => {
      results.push({
        token: chunk[idx],
        success: r.success,
        messageId: r.success ? r.messageId : undefined,
        error: r.success ? undefined : (r.error && r.error.code) || 'unknown',
      });
    });
  }
  return results;
}

async function sendToTopic(topic, payload) {
  init();

  if (state !== 'live') {
    return { topic, success: true, messageId: dryId(), simulated: true };
  }

  const base = buildMessageBase(payload);
  try {
    const messageId = await admin.messaging().send({ ...base, topic });
    return { topic, success: true, messageId };
  } catch (err) {
    return { topic, success: false, error: err.code || err.message };
  }
}

async function subscribeToTopic(tokens, topic) {
  init();
  if (state !== 'live') return { topic, success_count: tokens.length, failure_count: 0, simulated: true };
  const res = await admin.messaging().subscribeToTopic(tokens, topic);
  return { topic, success_count: res.successCount, failure_count: res.failureCount };
}

async function unsubscribeFromTopic(tokens, topic) {
  init();
  if (state !== 'live') return { topic, success_count: tokens.length, failure_count: 0, simulated: true };
  const res = await admin.messaging().unsubscribeFromTopic(tokens, topic);
  return { topic, success_count: res.successCount, failure_count: res.failureCount };
}

function isDeadTokenError(code) {
  return DEAD_TOKEN_ERRORS.has(code);
}

module.exports = {
  getMode,
  sendToTokens,
  sendToTopic,
  subscribeToTopic,
  unsubscribeFromTopic,
  isDeadTokenError,
};
