const crypto = require('crypto');
const { db } = require('../config/database');

const TELEMETRY_BATCH_SIZE = 25;
const TELEMETRY_FLUSH_INTERVAL_MS = 750;
const requestLogBuffer = [];
let flushTimer = null;
let flushing = false;

function structuredLog(level, message, meta = {}) {
  if (process.env.NODE_ENV === 'production' || process.env.STRUCTURED_LOGS === 'true') {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...meta
    };
    const line = JSON.stringify(entry);
    if (level === 'ERROR' || level === 'CRITICAL') {
      console.error(line);
    } else {
      console.log(line);
    }
  }
}

async function reportToSentry(errOrMessage, context = {}) {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace(/\//g, '');
    const publicKey = parsed.username;
    const storeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`;
    const isErr = errOrMessage instanceof Error;
    const payload = {
      event_id: crypto.randomUUID().replace(/-/g, ''),
      timestamp: new Date().toISOString(),
      platform: 'node',
      level: 'error',
      environment: process.env.NODE_ENV || 'production',
      message: isErr ? errOrMessage.message : String(errOrMessage),
      extra: context
    };
    await fetch(storeUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=gmritdu-node/1.0`
      },
      body: JSON.stringify(payload)
    }).catch(() => {});
  } catch {
    // Never fail live traffic on monitoring export error
  }
}

async function flushTelemetryLogs() {
  if (flushing || requestLogBuffer.length === 0) return;
  flushing = true;
  const batch = requestLogBuffer.splice(0, TELEMETRY_BATCH_SIZE);
  try {
    const values = [];
    const placeholders = batch.map((row, idx) => {
      const base = idx * 8;
      values.push(row.traceId, row.method, row.path, row.statusCode, row.durationMs, row.ip, row.userId, row.userAgent);
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8})`;
    });
    await db.run(
      `INSERT INTO telemetry_requests (trace_id, method, path, status_code, duration_ms, ip_address, user_id, user_agent) VALUES ${placeholders.join(', ')}`,
      values
    );
  } catch {
    // Preserve stability even if telemetry sink is unavailable
  } finally {
    flushing = false;
  }
}

function startTelemetryFlushLoop() {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    flushTelemetryLogs().catch(() => {});
  }, TELEMETRY_FLUSH_INTERVAL_MS);
  if (typeof flushTimer.unref === 'function') flushTimer.unref();
}

function enqueueTelemetryLog(entry) {
  startTelemetryFlushLoop();
  if (requestLogBuffer.length >= 500) {
    requestLogBuffer.shift();
  }
  requestLogBuffer.push(entry);
  if (requestLogBuffer.length >= TELEMETRY_BATCH_SIZE) {
    flushTelemetryLogs().catch(() => {});
  }
}

// In-memory sliding window for ultra-fast telemetry calculations
const metricsWindow = {
  recentLatencies: [],
  maxLatenciesSize: 200,
  requestCounts: {
    total: 0,
    status2xx: 0,
    status3xx: 0,
    status4xx: 0,
    status5xx: 0
  },
  activeConnections: 0,
  startTime: Date.now()
};

const INSERT_REQUEST_SQL = `
  INSERT INTO telemetry_requests (trace_id, method, path, status_code, duration_ms, ip_address, user_id, user_agent)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
`;

const INSERT_SECURITY_SQL = `
  INSERT INTO telemetry_security_events (event_type, severity, details, ip_address, user_identifier)
  VALUES ($1, $2, $3, $4, $5)
`;

function logSecurityEvent(eventType, severity, details, ipAddress = '127.0.0.1', userIdentifier = 'ANONYMOUS') {
  return db.run(INSERT_SECURITY_SQL, [eventType, severity, details, ipAddress, userIdentifier])
    .catch((err) => {
      console.error('Failed to log security telemetry event:', err.message);
    });
}

function telemetryMiddleware(req, res, next) {
  // Exclude static assets from polluting database logs, but track them in memory
  const isStatic = req.path.startsWith('/css/') || req.path.startsWith('/js/') || req.path.startsWith('/assets/');
  const startNs = process.hrtime.bigint();
  const incomingTrace = req.headers['x-trace-id'] || req.headers['x-request-id'];
  const traceparent = req.headers['traceparent'];
  const traceId = incomingTrace
    ? String(incomingTrace).slice(0, 64)
    : (traceparent && String(traceparent).split('-')[1]) || crypto.randomUUID();

  req.traceId = traceId;
  res.setHeader('X-Trace-Id', traceId);

  // Attach X-Response-Time dynamically before response headers hit wire
  const origWriteHead = res.writeHead;
  res.writeHead = function writeHeadWithTiming(...args) {
    if (!res.headersSent) {
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      res.setHeader('X-Response-Time', `${elapsedMs.toFixed(2)}ms`);
    }
    return origWriteHead.apply(this, args);
  };

  metricsWindow.activeConnections += 1;
  metricsWindow.requestCounts.total += 1;

  res.on('finish', () => {
    metricsWindow.activeConnections = Math.max(0, metricsWindow.activeConnections - 1);
    const durationMs = parseFloat((Number(process.hrtime.bigint() - startNs) / 1e6).toFixed(2));

    // Update status distribution
    const code = res.statusCode;
    if (code >= 200 && code < 300) metricsWindow.requestCounts.status2xx += 1;
    else if (code >= 300 && code < 400) metricsWindow.requestCounts.status3xx += 1;
    else if (code >= 400 && code < 500) {
      metricsWindow.requestCounts.status4xx += 1;
      if (code === 401 || code === 403) {
        logSecurityEvent(
          code === 401 ? 'UNAUTHORIZED_ACCESS_ATTEMPT' : 'FORBIDDEN_RESOURCE_ACCESS',
          'WARNING',
          `Path: ${req.method} ${req.originalUrl} - IP: ${req.ip || '127.0.0.1'}`,
          req.ip || '127.0.0.1',
          req.user ? req.user.email : 'UNAUTHENTICATED'
        );
      }
    } else if (code >= 500) {
      metricsWindow.requestCounts.status5xx += 1;
      logSecurityEvent(
        'SERVER_ERROR_5XX',
        'CRITICAL',
        `Internal error on ${req.method} ${req.originalUrl} - Code: ${code}`,
        req.ip || '127.0.0.1',
        req.user ? req.user.email : 'SYSTEM'
      );
      reportToSentry(`HTTP ${code} on ${req.method} ${req.originalUrl}`, { traceId, durationMs });
    }

    // Sliding window of latencies
    metricsWindow.recentLatencies.push(durationMs);
    if (metricsWindow.recentLatencies.length > metricsWindow.maxLatenciesSize) {
      metricsWindow.recentLatencies.shift();
    }

    if (!isStatic && (req.originalUrl.startsWith('/api/') || req.baseUrl.startsWith('/api/'))) {
      const ip = req.ip || (req.connection && req.connection.remoteAddress) || '127.0.0.1';
      const userId = req.user ? (req.user.userId || req.user.user_id || null) : null;
      const userAgent = req.get('User-Agent') || 'Unknown';
      enqueueTelemetryLog({
        traceId,
        method: req.method,
        path: req.originalUrl,
        statusCode: code,
        durationMs,
        ip,
        userId,
        userAgent: userAgent.substring(0, 150)
      });
      structuredLog(code >= 500 ? 'ERROR' : 'INFO', `${req.method} ${req.originalUrl}`, {
        traceId,
        statusCode: code,
        durationMs,
        userId
      });
    }
  });

  next();
}

function getTelemetrySnapshot() {
  const uptimeSeconds = Math.floor((Date.now() - metricsWindow.startTime) / 1000);
  const latencies = [...metricsWindow.recentLatencies].sort((a, b) => a - b);
  const avgLatency = latencies.length > 0 
    ? parseFloat((latencies.reduce((acc, v) => acc + v, 0) / latencies.length).toFixed(2)) 
    : 0;
  
  const p50 = latencies.length > 0 ? latencies[Math.floor(latencies.length * 0.5)] : 0;
  const p95 = latencies.length > 0 ? latencies[Math.floor(latencies.length * 0.95)] : 0;
  const maxLatency = latencies.length > 0 ? latencies[latencies.length - 1] : 0;

  const memoryUsage = process.memoryUsage();

  return {
    uptimeSeconds,
    activeConnections: metricsWindow.activeConnections,
    requestCounts: metricsWindow.requestCounts,
    latency: {
      averageMs: avgLatency,
      p50Ms: p50,
      p95Ms: p95,
      maxMs: maxLatency,
      sampleSize: latencies.length
    },
    system: {
      heapUsedMb: parseFloat((memoryUsage.heapUsed / 1024 / 1024).toFixed(2)),
      heapTotalMb: parseFloat((memoryUsage.heapTotal / 1024 / 1024).toFixed(2)),
      rssMb: parseFloat((memoryUsage.rss / 1024 / 1024).toFixed(2)),
      nodeVersion: process.version,
      platform: process.platform
    }
  };
}

module.exports = {
  telemetryMiddleware,
  logSecurityEvent,
  getTelemetrySnapshot,
  flushTelemetryLogs,
  reportToSentry,
  structuredLog
};
