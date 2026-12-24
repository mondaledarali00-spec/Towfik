'use strict';

// API-key authentication + simple per-key rate limiting.

const crypto = require('crypto');

const buckets = new Map(); // key -> { count, resetAt }

function configuredKeys() {
  return (process.env.API_KEYS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

// Hash first so timingSafeEqual always gets equal-length buffers (no length leak).
function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function keysMatch(a, b) {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function extractKey(req) {
  const header = (req.get('x-api-key') || '').trim();
  if (header) return header;
  const auth = (req.get('authorization') || '').trim();
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  return m ? m[1].trim() : '';
}

function auth(req, res, next) {
  const keys = configuredKeys();
  if (!keys.length) {
    return res.status(500).json({
      ok: false,
      error: 'server_not_configured',
      message: 'No API keys configured. Add API_KEYS=... to push-server/.env (generate one with: npm run genkey)',
    });
  }

  const provided = extractKey(req);
  if (!provided) {
    return res.status(401).json({
      ok: false,
      error: 'unauthorized',
      message: 'Missing API key. Send header X-API-Key: <key> (or Authorization: Bearer <key>)',
    });
  }

  const match = keys.find((k) => keysMatch(k, provided));
  if (!match) {
    return res.status(401).json({ ok: false, error: 'unauthorized', message: 'Invalid API key' });
  }

  // Rate limit: N requests / minute / key
  const limit = Math.max(1, parseInt(process.env.RATE_LIMIT_PER_MIN || '300', 10) || 300);
  const now = Date.now();
  let bucket = buckets.get(match);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + 60_000 };
    buckets.set(match, bucket);
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return res.status(429).json({
      ok: false,
      error: 'rate_limited',
      message: `Rate limit of ${limit} requests/minute exceeded`,
      retry_after_seconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    });
  }

  req.apiKey = match;
  next();
}

module.exports = { auth, configuredKeys };
