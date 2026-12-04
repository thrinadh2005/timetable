const {
  INSTANCE_ID,
  isRedisReady,
  kvGet,
  kvSet,
  kvDel,
  kvDelByPrefix,
  publishChannel,
  subscribeChannel
} = require('./redisClient');

const CACHE_CHANNEL = 'gmritdu:cache:invalidate';
const CACHE_PREFIX = 'cache:v1:';
const L1_MAX_ENTRIES = 1500;

const l1Cache = new Map(); // fullKey -> { data, expiresAt }
const inFlight = new Map(); // fullKey -> Promise

const stats = {
  l1Hits: 0,
  l2Hits: 0,
  misses: 0,
  sets: 0,
  invalidations: 0
};

let busSubscribed = false;

function ensureCacheInvalidationBus() {
  if (busSubscribed) return;
  busSubscribed = true;
  subscribeChannel(CACHE_CHANNEL, (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.origin === INSTANCE_ID) return;
    if (msg.prefix) {
      deleteLocalPrefix(msg.prefix);
    } else if (Array.isArray(msg.keys)) {
      for (const key of msg.keys) {
        l1Cache.delete(normalizeKey(key));
      }
    }
  }).catch(() => {});
}

function normalizeKey(key) {
  return key.startsWith(CACHE_PREFIX) ? key : `${CACHE_PREFIX}${key}`;
}

function deleteLocalPrefix(prefix) {
  const fullPrefix = normalizeKey(prefix);
  for (const key of Array.from(l1Cache.keys())) {
    if (key.startsWith(fullPrefix)) {
      l1Cache.delete(key);
    }
  }
}

function setL1(fullKey, data, ttlSeconds) {
  if (l1Cache.size >= L1_MAX_ENTRIES && !l1Cache.has(fullKey)) {
    const oldest = l1Cache.keys().next().value;
    if (oldest !== undefined) l1Cache.delete(oldest);
  }
  l1Cache.set(fullKey, {
    data,
    expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000
  });
}

function getL1(fullKey) {
  const entry = l1Cache.get(fullKey);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    l1Cache.delete(fullKey);
    return undefined;
  }
  // Touch LRU order
  l1Cache.delete(fullKey);
  l1Cache.set(fullKey, entry);
  return entry.data;
}

/**
 * L1 + L2 read-through cache with singleflight request coalescing.
 * Prevents thundering-herd DB queries when concurrent requests hit the same uncached key.
 */
async function getOrSet(key, ttlSeconds, loaderFn) {
  ensureCacheInvalidationBus();
  if (process.env.DISABLE_READ_CACHE === '1') {
    return loaderFn();
  }

  const fullKey = normalizeKey(key);
  const localHit = getL1(fullKey);
  if (localHit !== undefined) {
    stats.l1Hits += 1;
    return localHit;
  }

  if (isRedisReady()) {
    const raw = await kvGet(fullKey);
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        stats.l2Hits += 1;
        setL1(fullKey, parsed, ttlSeconds);
        return parsed;
      } catch {
        // Fall through to reload if corrupted
      }
    }
  }

  if (inFlight.has(fullKey)) {
    return inFlight.get(fullKey);
  }

  const promise = (async () => {
    try {
      stats.misses += 1;
      const result = await loaderFn();
      if (result !== undefined && result !== null) {
        stats.sets += 1;
        setL1(fullKey, result, ttlSeconds);
        if (isRedisReady()) {
          await kvSet(fullKey, JSON.stringify(result), ttlSeconds);
        }
      }
      return result;
    } finally {
      inFlight.delete(fullKey);
    }
  })();

  inFlight.set(fullKey, promise);
  return promise;
}

async function invalidatePrefix(...prefixes) {
  ensureCacheInvalidationBus();
  for (const prefix of prefixes.flat().filter(Boolean)) {
    stats.invalidations += 1;
    deleteLocalPrefix(prefix);
    await kvDelByPrefix(normalizeKey(prefix));
    await publishChannel(CACHE_CHANNEL, {
      origin: INSTANCE_ID,
      prefix
    });
  }
}

async function invalidateKeys(...keys) {
  ensureCacheInvalidationBus();
  const normalized = keys.flat().filter(Boolean).map(normalizeKey);
  if (normalized.length === 0) return;
  stats.invalidations += normalized.length;
  for (const k of normalized) l1Cache.delete(k);
  await kvDel(...normalized);
  await publishChannel(CACHE_CHANNEL, {
    origin: INSTANCE_ID,
    keys: normalized
  });
}

function clearAllCache() {
  l1Cache.clear();
  stats.invalidations += 1;
}

async function invalidateAcademicCaches(scope = 'all') {
  const scopeMap = {
    departments: ['departments:', 'schools:', 'hierarchy:', 'dashboard:'],
    timetable: ['timetable:', 'hierarchy:', 'availability:', 'workload:', 'staff:', 'labs:', 'dashboard:'],
    availability: ['availability:', 'hierarchy:', 'labs:', 'dashboard:'],
    staff: ['staff:', 'workload:', 'hierarchy:', 'departments:', 'dashboard:'],
    labs: ['labs:', 'availability:', 'hierarchy:', 'departments:', 'dashboard:'],
    events: ['events:', 'dashboard:'],
    subjects: ['subjects:', 'hierarchy:', 'timetable:']
  };
  const prefixes = scopeMap[scope] || [
    'departments:', 'schools:', 'hierarchy:', 'timetable:', 'availability:',
    'staff:', 'labs:', 'events:', 'subjects:', 'sections:', 'versions:', 'workload:', 'dashboard:'
  ];
  return invalidatePrefix(...prefixes);
}

function getCacheStats() {
  const totalReads = stats.l1Hits + stats.l2Hits + stats.misses;
  const hitCount = stats.l1Hits + stats.l2Hits;
  return {
    l1Entries: l1Cache.size,
    l1Hits: stats.l1Hits,
    l2Hits: stats.l2Hits,
    misses: stats.misses,
    hitRatio: totalReads > 0 ? Number((hitCount / totalReads).toFixed(4)) : 1,
    sets: stats.sets,
    invalidations: stats.invalidations
  };
}

module.exports = {
  getOrSet,
  invalidatePrefix,
  invalidateKeys,
  invalidateAcademicCaches,
  clearAllCache,
  getCacheStats
};
