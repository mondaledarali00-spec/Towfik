'use strict';

// Push notification API server.
// Endpoints are all under /api/v1 and require an API key (X-API-Key header).

require('./lib/env');

const express = require('express');
const cors = require('cors');
const store = require('./lib/store');
const { auth } = require('./lib/auth');
const fcm = require('./lib/fcm');

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '256kb' }));

const PORT = parseInt(process.env.PORT || '3000', 10);
const VERSION = require('./package.json').version;

function bad(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

const TOPIC_RE = /^[a-zA-Z0-9-_.~%]+$/;

function validateTopic(topic) {
  if (typeof topic !== 'string' || !topic) throw bad('`topic` must be a non-empty string');
  if (topic.length > 500) throw bad('`topic` too long (max 500 chars)');
  if (!TOPIC_RE.test(topic)) throw bad('`topic` may only contain letters, numbers and - _ . ~ %');
}

// ---------------------------------------------------------------------------
// Health / info (no auth)
// ---------------------------------------------------------------------------
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'push-server',
    version: VERSION,
    mode: fcm.getMode(),
    devices: store.count(),
    uptime_seconds: Math.round(process.uptime()),
  });
});

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------
app.post(
  '/api/v1/devices',
  auth,
  asyncHandler(async (req, res) => {
    const { token, platform, user_id, tags, topics } = req.body || {};
    if (typeof token !== 'string' || !token.trim()) throw bad('`token` is required (the FCM device token)');
    if (token.length > 4096) throw bad('`token` too long');

    const device = store.upsert({ token: token.trim(), platform, user_id, tags, topics });
    res.status(201).json({ ok: true, device });
  })
);

app.get(
  '/api/v1/devices',
  auth,
  asyncHandler(async (req, res) => {
    const { platform, user_id, tag, topic } = req.query;
    const devices = store.list({ platform, user_id, tag, topic });
    res.json({ ok: true, count: devices.length, devices });
  })
);

app.get(
  '/api/v1/stats',
  auth,
  asyncHandler(async (req, res) => {
    res.json({ ok: true, mode: fcm.getMode(), ...store.stats() });
  })
);

// Unregister: DELETE /api/v1/devices  body {"token": "..."}
//         or  DELETE /api/v1/devices/<url-encoded-token>
async function unregister(req, res) {
  const token = (req.body && req.body.token) || req.query.token || req.params.token || '';
  if (!token) throw bad('`token` is required');
  const removed = store.remove(decodeURIComponent(token));
  if (!removed) return res.status(404).json({ ok: false, error: 'not_found', message: 'Device not found' });
  res.json({ ok: true, removed: 1 });
}

app.delete('/api/v1/devices', auth, asyncHandler(unregister));
app.delete('/api/v1/devices/:token', auth, asyncHandler(unregister));

// ---------------------------------------------------------------------------
// Topics
// ---------------------------------------------------------------------------
app.post(
  '/api/v1/topics/subscribe',
  auth,
  asyncHandler(async (req, res) => {
    const { token, topic } = req.body || {};
    if (typeof token !== 'string' || !token) throw bad('`token` is required');
    validateTopic(topic);

    const device = store.subscribeTopics(token, [topic]);
    if (!device) return res.status(404).json({ ok: false, error: 'not_found', message: 'Register the device first (POST /api/v1/devices)' });

    const fcmResult = await fcm.subscribeToTopic([token], topic);
    res.json({ ok: true, device, fcm: fcmResult });
  })
);

app.post(
  '/api/v1/topics/unsubscribe',
  auth,
  asyncHandler(async (req, res) => {
    const { token, topic } = req.body || {};
    if (typeof token !== 'string' || !token) throw bad('`token` is required');
    validateTopic(topic);

    const device = store.unsubscribeTopics(token, [topic]);
    if (!device) return res.status(404).json({ ok: false, error: 'not_found', message: 'Device not found' });

    const fcmResult = await fcm.unsubscribeFromTopic([token], topic);
    res.json({ ok: true, device, fcm: fcmResult });
  })
);

// ---------------------------------------------------------------------------
// Send a notification
// ---------------------------------------------------------------------------
app.post(
  '/api/v1/notifications/send',
  auth,
  asyncHandler(async (req, res) => {
    const { to, title, body, data, image, priority, ttl_seconds, collapse_key } = req.body || {};

    if (!to || typeof to !== 'object' || !to.type) {
      throw bad('`to` is required: { "type": "token" | "tokens" | "topic" | "all" | "user" | "tag", "value": ... }');
    }
    if (!title && !body && (!data || !Object.keys(data).length)) {
      throw bad('Provide `title` and/or `body` (or a non-empty `data` object)');
    }

    const payload = {
      title,
      body,
      data,
      image,
      priority: priority === 'normal' ? 'normal' : 'high',
      ttlSeconds: ttl_seconds != null ? Number(ttl_seconds) : undefined,
      collapseKey: collapse_key,
    };

    let tokens = [];
    let topic = null;

    switch (to.type) {
      case 'token':
        if (typeof to.value !== 'string' || !to.value) throw bad('`to.value` must be a device token string');
        tokens = [to.value];
        break;
      case 'tokens':
        if (!Array.isArray(to.value) || !to.value.length) throw bad('`to.value` must be a non-empty array of tokens');
        tokens = to.value.filter((t) => typeof t === 'string' && t);
        break;
      case 'topic':
        validateTopic(to.value);
        topic = to.value;
        break;
      case 'all':
        tokens = store.list().map((d) => d.token);
        break;
      case 'user':
        if (to.value == null || to.value === '') throw bad('`to.value` (user_id) is required for type "user"');
        tokens = store.list({ user_id: to.value }).map((d) => d.token);
        break;
      case 'tag':
        if (typeof to.value !== 'string' || !to.value) throw bad('`to.value` (tag) is required for type "tag"');
        tokens = store.list({ tag: to.value }).map((d) => d.token);
        break;
      default:
        throw bad('Unknown `to.type`. Use: token, tokens, topic, all, user, tag');
    }

    if (!topic && tokens.length === 0) {
      return res.json({
        ok: true,
        mode: fcm.getMode(),
        requested: 0,
        delivered: 0,
        skipped: true,
        message: 'No matching devices registered',
      });
    }

    const results = topic
      ? [await fcm.sendToTopic(topic, payload)]
      : await fcm.sendToTokens(tokens, payload);

    // Auto-cleanup: drop tokens FCM reports as dead so lists stay fresh.
    const dead = results.filter((r) => !r.success && fcm.isDeadTokenError(r.error)).map((r) => r.token);
    const removed = dead.length ? store.removeMany(dead) : 0;

    const delivered = results.filter((r) => r.success).length;
    const response = {
      ok: delivered > 0 || results.length === 0,
      mode: fcm.getMode(),
      target: topic ? { type: 'topic', value: topic } : { type: to.type, value: to.value ?? null },
      requested: topic ? 1 : tokens.length,
      delivered,
      failed: results.length - delivered,
      dead_tokens_removed: removed,
      results,
    };
    if (fcm.getMode() !== 'live') {
      response.warning = 'Simulated delivery — configure Firebase credentials in .env to send real pushes';
    }
    res.json(response);
  })
);

// ---------------------------------------------------------------------------
// 404 + error handling
// ---------------------------------------------------------------------------
app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'not_found', message: `Unknown route: ${req.method} ${req.path}` });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error('[error]', err);
  res.status(status).json({ ok: false, error: status >= 500 ? 'server_error' : 'bad_request', message: err.message });
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[server] push-server v${VERSION} listening on :${PORT}`);
    console.log(`[server] mode: ${fcm.getMode()} | devices: ${store.count()}`);
    console.log(`[server] health check: http://localhost:${PORT}/health`);
  });
}

module.exports = app;
