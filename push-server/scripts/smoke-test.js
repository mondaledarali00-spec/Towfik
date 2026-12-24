'use strict';

// End-to-end smoke test: starts the server in DRY_RUN mode on a test port,
// exercises every endpoint with a real API key, and asserts the responses.
// Usage: npm run smoke

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = 3111;
const KEY = 'tpk_smoke_test_123';
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = path.join(__dirname, '..', '.tmp-test');

let passed = 0;
let failed = 0;

function check(name, cond, extra) {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${name}${extra ? ' — ' + JSON.stringify(extra) : ''}`);
  }
}

async function req(method, urlPath, body, withKey = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (withKey) headers['X-API-Key'] = KEY;
  const res = await fetch(BASE + urlPath, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* ignore */
  }
  return { status: res.status, json };
}

async function waitForHealth() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(BASE + '/health');
      if (res.ok) return res.json();
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
}

async function main() {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });

  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      API_KEYS: KEY,
      DRY_RUN: '1',
      DATA_DIR,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => process.stdout.write('  [server] ' + d));
  child.stderr.on('data', (d) => process.stderr.write('  [server] ' + d));

  const kill = () => {
    try {
      child.kill('SIGTERM');
    } catch {
      /* already dead */
    }
  };

  try {
    console.log('\n1. Health + auth');
    const health = await waitForHealth();
    check('health ok', health.ok === true, health);
    check('mode is dry-run', health.mode === 'dry-run', health);
    check('devices starts at 0', health.devices === 0, health);

    const noKey = await req('GET', '/api/v1/devices', undefined, false);
    check('missing key -> 401', noKey.status === 401, noKey);
    const badKey = await fetch(BASE + '/api/v1/devices', { headers: { 'X-API-Key': 'wrong-key' } });
    check('wrong key -> 401', badKey.status === 401);

    console.log('\n2. Register devices');
    const a = await req('POST', '/api/v1/devices', {
      token: 'token-alpha-123',
      platform: 'android',
      user_id: 'user-42',
      tags: ['beta-testers'],
    });
    check('register android -> 201', a.status === 201 && a.json.ok, a.json);
    const b = await req('POST', '/api/v1/devices', {
      token: 'token-beta-456',
      platform: 'ios',
      user_id: 'user-42',
    });
    check('register ios -> 201', b.status === 201 && b.json.ok, b.json);

    const list = await req('GET', '/api/v1/devices');
    check('list has 2 devices', list.json.count === 2, list.json);
    const byUser = await req('GET', '/api/v1/devices?user_id=user-42');
    check('filter by user_id -> 2', byUser.json.count === 2, byUser.json);

    console.log('\n3. Send notifications');
    const toToken = await req('POST', '/api/v1/notifications/send', {
      to: { type: 'token', value: 'token-alpha-123' },
      title: 'Hello from push-server',
      body: 'This is a test push',
      data: { screen: 'home' },
    });
    check('send to token -> delivered 1', toToken.json.delivered === 1, toToken.json);
    check('result marked simulated', toToken.json.results[0].simulated === true, toToken.json);

    const toAll = await req('POST', '/api/v1/notifications/send', {
      to: { type: 'all' },
      title: 'Broadcast',
      body: 'Everyone gets this',
    });
    check('broadcast -> delivered 2', toAll.json.delivered === 2, toAll.json);

    const toUser = await req('POST', '/api/v1/notifications/send', {
      to: { type: 'user', value: 'user-42' },
      title: 'Personal',
      body: 'Hi user 42',
    });
    check('send to user -> delivered 2', toUser.json.delivered === 2, toUser.json);

    const missing = await req('POST', '/api/v1/notifications/send', {
      to: { type: 'all' },
    });
    check('no title/body/data -> 400', missing.status === 400, missing.json);

    console.log('\n4. Topics');
    const sub = await req('POST', '/api/v1/topics/subscribe', {
      token: 'token-alpha-123',
      topic: 'news',
    });
    check('subscribe topic', sub.json.ok && sub.json.device.topics.includes('news'), sub.json);

    const toTopic = await req('POST', '/api/v1/notifications/send', {
      to: { type: 'topic', value: 'news' },
      title: 'Breaking news',
      body: 'Topic push works',
    });
    check('send to topic -> delivered 1', toTopic.json.delivered === 1, toTopic.json);

    const badTopic = await req('POST', '/api/v1/topics/subscribe', {
      token: 'token-alpha-123',
      topic: 'bad topic!',
    });
    check('invalid topic -> 400', badTopic.status === 400, badTopic.json);

    console.log('\n5. Unregister');
    const del = await req('DELETE', '/api/v1/devices', { token: 'token-beta-456' });
    check('delete device', del.json.ok, del.json);
    const list2 = await req('GET', '/api/v1/devices');
    check('1 device left', list2.json.count === 1, list2.json);
    const delAgain = await req('DELETE', '/api/v1/devices', { token: 'token-beta-456' });
    check('delete missing -> 404', delAgain.status === 404, delAgain.json);
  } catch (err) {
    failed += 1;
    console.error('  ✗ test run crashed:', err.message);
  } finally {
    kill();
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main();
