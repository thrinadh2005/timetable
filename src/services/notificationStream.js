const { isRedisReady, publishChannel, subscribeChannel } = require('./redisClient');

const REALTIME_CHANNEL = 'gmritdu:realtime';
const HEARTBEAT_MS = 25000;

// In-memory map of connected SSE sockets on this instance: userId -> Set<ServerResponse>
const clients = new Map();
let realtimeSubscribed = false;

function deliverLocalToUser(userId, payload) {
  const set = clients.get(userId);
  if (!set || set.size === 0) return;
  const serialized = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) {
    try {
      res.write(serialized);
    } catch {
      set.delete(res);
    }
  }
}

function deliverLocalBroadcast(event, payload) {
  const serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const set of clients.values()) {
    for (const res of set) {
      try {
        res.write(serialized);
      } catch {
        set.delete(res);
      }
    }
  }
}

function initRealtimeSync() {
  if (realtimeSubscribed) return;
  realtimeSubscribed = true;
  subscribeChannel(REALTIME_CHANNEL, (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.broadcast) {
      deliverLocalBroadcast(msg.event || 'message', msg.payload);
    } else if (msg.userId) {
      deliverLocalToUser(msg.userId, msg.payload);
    }
  }).catch((err) => {
    console.warn('[SSE] Realtime channel subscription warning:', err.message);
  });
}

function subscribe(req, res, userId) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');

  // On serverless platforms (e.g. Vercel), close cleanly after sending a gentle retry interval
  // so EventSource stays healthy without holding an open Lambda socket or consuming Active CPU.
  if (process.env.VERCEL === '1') {
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    try {
      res.write(`retry: 45000\nevent: connected\ndata: ${JSON.stringify({ userId, mode: 'serverless', connectedAt: new Date().toISOString() })}\n\n`);
    } catch {
      // ignore
    }
    return res.end();
  }

  initRealtimeSync();
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  if (!clients.has(userId)) {
    clients.set(userId, new Set());
  }
  const userSet = clients.get(userId);
  userSet.add(res);

  try {
    res.write(`event: connected\ndata: ${JSON.stringify({ userId, connectedAt: new Date().toISOString() })}\n\n`);
  } catch {
    // Socket closed immediately
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      userSet.delete(res);
      if (userSet.size === 0) clients.delete(userId);
    }
  }, HEARTBEAT_MS);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  req.on('close', () => {
    clearInterval(heartbeat);
    userSet.delete(res);
    if (userSet.size === 0) {
      clients.delete(userId);
    }
  });
}

function publish(userId, payload) {
  if (isRedisReady()) {
    publishChannel(REALTIME_CHANNEL, { userId, payload }).catch(() => {
      deliverLocalToUser(userId, payload);
    });
    return;
  }
  deliverLocalToUser(userId, payload);
}

function broadcast(event, payload) {
  if (event === 'data_change' || event === 'booking_change') {
    try {
      const { invalidateAcademicCaches } = require('./cacheService');
      invalidateAcademicCaches().catch(() => {});
    } catch {
      // Avoid circular load blocking
    }
  }
  if (isRedisReady()) {
    publishChannel(REALTIME_CHANNEL, { broadcast: true, event, payload }).catch(() => {
      deliverLocalBroadcast(event, payload);
    });
    return;
  }
  deliverLocalBroadcast(event, payload);
}

function connectionCount() {
  let total = 0;
  for (const set of clients.values()) {
    total += set.size;
  }
  return total;
}

function closeAllStreams() {
  for (const set of clients.values()) {
    for (const res of set) {
      try {
        res.end();
      } catch {
        // Ignore already-closed response
      }
    }
    set.clear();
  }
  clients.clear();
}

module.exports = {
  initRealtimeSync,
  subscribe,
  publish,
  broadcast,
  connectionCount,
  closeAllStreams
};
