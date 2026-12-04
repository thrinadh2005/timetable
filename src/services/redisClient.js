const EventEmitter = require('events');
const IORedis = require('ioredis');

const INSTANCE_ID = `node-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
const MEMORY_MAX_KEYS = 5000;

const localStore = new Map(); // key -> { value, expiresAt }
const localBus = new EventEmitter();
localBus.setMaxListeners(50);

let commandClient = null;
let subscriberClient = null;
let initialized = false;
let redisReady = false;
let lastError = null;
let errorCount = 0;

const subscribedChannels = new Map(); // channel -> Set<Function>

// Periodic cleanup of expired local fallback keys (unref'd so tests never hang)
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of localStore.entries()) {
    if (entry.expiresAt && entry.expiresAt <= now) {
      localStore.delete(key);
    }
  }
}, 60 * 1000);
if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

function getRedisUrl() {
  if (process.env.NODE_ENV === 'test' && process.env.FORCE_REDIS_IN_TEST !== '1') {
    return null;
  }
  const url = String(process.env.REDIS_URL || '').trim();
  return url || null;
}

function maskRedisUrl(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return 'redis://configured';
  }
}

function setLocalEntry(key, value, ttlSeconds) {
  if (localStore.size >= MEMORY_MAX_KEYS && !localStore.has(key)) {
    const oldestKey = localStore.keys().next().value;
    if (oldestKey !== undefined) localStore.delete(oldestKey);
  }
  const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
  localStore.set(key, { value, expiresAt });
}

function getLocalEntry(key) {
  const entry = localStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    localStore.delete(key);
    return null;
  }
  return entry.value;
}

async function initRedis() {
  if (initialized) return isRedisReady();
  initialized = true;

  const redisUrl = getRedisUrl();
  if (!redisUrl) {
    return false;
  }

  const baseOptions = {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: Number(process.env.REDIS_CONNECT_TIMEOUT_MS || 3000),
    retryStrategy(times) {
      if (times > 5) return null; // Graceful fallback to in-memory after 5 retries
      return Math.min(times * 250, 2000);
    }
  };

  commandClient = new IORedis(redisUrl, baseOptions);
  subscriberClient = new IORedis(redisUrl, baseOptions);

  commandClient.on('ready', () => {
    redisReady = true;
    lastError = null;
  });
  commandClient.on('end', () => {
    redisReady = false;
  });
  commandClient.on('error', (err) => {
    errorCount += 1;
    lastError = err.message;
    redisReady = false;
  });

  subscriberClient.on('error', (err) => {
    errorCount += 1;
    lastError = err.message;
  });
  subscriberClient.on('message', (channel, rawMessage) => {
    const handlers = subscribedChannels.get(channel);
    if (!handlers || handlers.size === 0) return;
    let parsed = rawMessage;
    try {
      parsed = JSON.parse(rawMessage);
    } catch {
      // Keep raw string if non-JSON
    }
    for (const handler of handlers) {
      try {
        handler(parsed, channel);
      } catch (e) {
        console.warn('[Redis] Subscriber handler warning:', e.message);
      }
    }
  });

  try {
    await Promise.all([commandClient.connect(), subscriberClient.connect()]);
    redisReady = true;
    for (const channel of subscribedChannels.keys()) {
      await subscriberClient.subscribe(channel);
    }
    return true;
  } catch (err) {
    errorCount += 1;
    lastError = err.message;
    redisReady = false;
    console.warn(`[Redis] Unavailable (${err.message}). Running with high-speed in-memory fallback.`);
    return false;
  }
}

function isRedisReady() {
  return Boolean(redisReady && commandClient && commandClient.status === 'ready');
}

function isRedisConfigured() {
  return Boolean(getRedisUrl());
}

async function kvGet(key) {
  if (isRedisReady()) {
    try {
      const val = await commandClient.get(key);
      return val;
    } catch (err) {
      errorCount += 1;
      lastError = err.message;
    }
  }
  const local = getLocalEntry(key);
  return local === null || local === undefined ? null : String(local);
}

async function kvSet(key, value, ttlSeconds = 0) {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  setLocalEntry(key, serialized, ttlSeconds);
  if (isRedisReady()) {
    try {
      if (ttlSeconds > 0) {
        await commandClient.set(key, serialized, 'EX', Math.ceil(ttlSeconds));
      } else {
        await commandClient.set(key, serialized);
      }
      return true;
    } catch (err) {
      errorCount += 1;
      lastError = err.message;
    }
  }
  return true;
}

async function kvDel(...keys) {
  const flat = keys.flat().filter(Boolean);
  for (const k of flat) localStore.delete(k);
  if (flat.length > 0 && isRedisReady()) {
    try {
      await commandClient.del(...flat);
    } catch (err) {
      errorCount += 1;
      lastError = err.message;
    }
  }
}

async function kvDelByPrefix(prefix) {
  for (const key of Array.from(localStore.keys())) {
    if (key.startsWith(prefix)) localStore.delete(key);
  }
  if (isRedisReady()) {
    try {
      let cursor = '0';
      do {
        const [nextCursor, found] = await commandClient.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
        cursor = nextCursor;
        if (Array.isArray(found) && found.length > 0) {
          await commandClient.del(...found);
        }
      } while (cursor !== '0');
    } catch (err) {
      errorCount += 1;
      lastError = err.message;
    }
  }
}

/**
 * Atomic increment with TTL window — backs distributed rate limiting and login lockouts.
 * Returns { count, ttlMs }.
 */
async function kvIncrWithTtl(key, ttlSeconds) {
  const safeTtl = Math.max(1, Math.ceil(ttlSeconds));
  if (isRedisReady()) {
    try {
      const results = await commandClient
        .multi()
        .incr(key)
        .pttl(key)
        .exec();
      const count = Number(results?.[0]?.[1] || 1);
      let pttl = Number(results?.[1]?.[1] || -1);
      if (pttl < 0 || count === 1) {
        await commandClient.expire(key, safeTtl);
        pttl = safeTtl * 1000;
      }
      return { count, ttlMs: pttl };
    } catch (err) {
      errorCount += 1;
      lastError = err.message;
    }
  }

  const now = Date.now();
  const existing = localStore.get(key);
  if (!existing || (existing.expiresAt && existing.expiresAt <= now)) {
    const expiresAt = now + safeTtl * 1000;
    localStore.set(key, { value: '1', expiresAt });
    return { count: 1, ttlMs: safeTtl * 1000 };
  }

  const nextCount = (parseInt(existing.value, 10) || 0) + 1;
  existing.value = String(nextCount);
  localStore.set(key, existing);
  return { count: nextCount, ttlMs: Math.max(0, existing.expiresAt - now) };
}

async function kvGetInt(key) {
  const raw = await kvGet(key);
  if (raw === null) return 0;
  return parseInt(raw, 10) || 0;
}

async function publishChannel(channel, payload) {
  const envelope = typeof payload === 'string' ? payload : JSON.stringify(payload);
  if (isRedisReady()) {
    try {
      await commandClient.publish(channel, envelope);
      return true;
    } catch (err) {
      errorCount += 1;
      lastError = err.message;
    }
  }
  localBus.emit(channel, payload);
  return false;
}

async function subscribeChannel(channel, handler) {
  if (!subscribedChannels.has(channel)) {
    subscribedChannels.set(channel, new Set());
    localBus.on(channel, (payload) => {
      const handlers = subscribedChannels.get(channel);
      if (!handlers) return;
      for (const h of handlers) {
        try {
          h(payload, channel);
        } catch (e) {
          console.warn('[Redis-Fallback] Channel handler warning:', e.message);
        }
      }
    });
    if (subscriberClient && subscriberClient.status === 'ready') {
      try {
        await subscriberClient.subscribe(channel);
      } catch (err) {
        errorCount += 1;
        lastError = err.message;
      }
    }
  }
  subscribedChannels.get(channel).add(handler);
}

function getRedisStatus() {
  return {
    instanceId: INSTANCE_ID,
    configured: isRedisConfigured(),
    connected: isRedisReady(),
    mode: isRedisReady() ? 'redis' : 'memory-fallback',
    url: maskRedisUrl(getRedisUrl()),
    localKeyCount: localStore.size,
    errorCount,
    lastError
  };
}

async function closeRedis() {
  redisReady = false;
  initialized = false;
  const tasks = [];
  if (subscriberClient) {
    const sub = subscriberClient;
    subscriberClient = null;
    tasks.push(sub.quit().catch(() => sub.disconnect()));
  }
  if (commandClient) {
    const cmd = commandClient;
    commandClient = null;
    tasks.push(cmd.quit().catch(() => cmd.disconnect()));
  }
  await Promise.all(tasks);
}

module.exports = {
  INSTANCE_ID,
  initRedis,
  isRedisReady,
  isRedisConfigured,
  kvGet,
  kvSet,
  kvDel,
  kvDelByPrefix,
  kvIncrWithTtl,
  kvGetInt,
  publishChannel,
  subscribeChannel,
  getRedisStatus,
  closeRedis
};
