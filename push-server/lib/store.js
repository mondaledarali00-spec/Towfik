'use strict';

// JSON-file device store. No database needed; swap for Redis/Postgres later if you scale.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const FILE = path.join(DATA_DIR, 'devices.json');

let cache = null;

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    cache = null;
  }
  if (!cache || typeof cache !== 'object' || !Array.isArray(cache.devices)) {
    cache = { devices: [] };
  }
  return cache;
}

function persist() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
  fs.renameSync(tmp, FILE); // atomic-ish write
}

function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  return Array.from(new Set(tags.map(String).map((t) => t.trim()).filter(Boolean)));
}

function upsert({ token, platform, user_id = null, tags = [], topics = [] }) {
  const db = load();
  const now = new Date().toISOString();
  const cleanTags = normalizeTags(tags);
  const cleanTopics = normalizeTags(topics);
  let device = db.devices.find((d) => d.token === token);

  if (device) {
    if (platform) device.platform = String(platform);
    if (user_id !== null && user_id !== undefined && user_id !== '') device.user_id = String(user_id);
    device.tags = normalizeTags([...(device.tags || []), ...cleanTags]);
    device.topics = normalizeTags([...(device.topics || []), ...cleanTopics]);
    device.updated_at = now;
  } else {
    device = {
      token,
      platform: platform ? String(platform) : 'unknown',
      user_id: user_id !== null && user_id !== undefined && user_id !== '' ? String(user_id) : null,
      tags: cleanTags,
      topics: cleanTopics,
      created_at: now,
      updated_at: now,
    };
    db.devices.push(device);
  }
  persist();
  return device;
}

function get(token) {
  return load().devices.find((d) => d.token === token) || null;
}

function list({ platform, user_id, tag, topic } = {}) {
  return load().devices.filter((d) => {
    if (platform && d.platform !== platform) return false;
    if (user_id && d.user_id !== String(user_id)) return false;
    if (tag && !(d.tags || []).includes(tag)) return false;
    if (topic && !(d.topics || []).includes(topic)) return false;
    return true;
  });
}

function remove(token) {
  const db = load();
  const before = db.devices.length;
  db.devices = db.devices.filter((d) => d.token !== token);
  const removed = before - db.devices.length;
  if (removed) persist();
  return removed > 0;
}

function removeMany(tokens) {
  const set = new Set(tokens);
  const db = load();
  const before = db.devices.length;
  db.devices = db.devices.filter((d) => !set.has(d.token));
  const removed = before - db.devices.length;
  if (removed) persist();
  return removed;
}

function subscribeTopics(token, topics) {
  const device = get(token);
  if (!device) return null;
  device.topics = normalizeTags([...(device.topics || []), ...topics]);
  device.updated_at = new Date().toISOString();
  persist();
  return device;
}

function unsubscribeTopics(token, topics) {
  const device = get(token);
  if (!device) return null;
  const drop = new Set(topics.map(String));
  device.topics = (device.topics || []).filter((t) => !drop.has(t));
  device.updated_at = new Date().toISOString();
  persist();
  return device;
}

function count() {
  return load().devices.length;
}

function stats() {
  const devices = load().devices;
  const byPlatform = {};
  for (const d of devices) byPlatform[d.platform] = (byPlatform[d.platform] || 0) + 1;
  return { total: devices.length, by_platform: byPlatform };
}

module.exports = { upsert, get, list, remove, removeMany, subscribeTopics, unsubscribeTopics, count, stats };
