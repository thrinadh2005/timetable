const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const NODE_ENV = process.env.NODE_ENV || 'production';
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (NODE_ENV === 'production') {
    // Fail fast: an implicit/ephemeral signing secret in production would make
    // every issued token forgeable by anyone who knows the generator scheme.
    console.error('[FATAL] JWT_SECRET is not set. Refusing to start in production without an explicit signing secret. Set JWT_SECRET in the environment.');
    process.exit(1);
  }
  // Never fall back to a hard-coded, publicly known secret. Generate a strong
  // ephemeral secret instead so a development process is not trivially forgeable.
  JWT_SECRET = `GMRITDU_EPHEMERAL_${crypto.randomBytes(48).toString('hex')}`;
  console.warn('[SECURITY WARNING] JWT_SECRET is not set. Generated an ephemeral secret for this process only — sessions will be invalidated on restart. Set JWT_SECRET in the environment for production.');
} else if (NODE_ENV === 'production' && JWT_SECRET.length < 32) {
  console.warn('[SECURITY WARNING] JWT_SECRET is shorter than 32 characters. Use a high-entropy secret (>= 32 chars) in production.');
}

const { kvGet, kvSet, isRedisReady } = require('../services/redisClient');

// Local + Distributed Redis token blacklist for immediate multi-instance session termination on logout
const tokenBlacklist = new Set();

function hashTokenKey(token) {
  return `sec:blacklist:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;
}

function parseCookies(req) {
  if (req.cookies && typeof req.cookies === 'object') return req.cookies;
  const header = req.headers?.cookie;
  const parsed = {};
  if (!header || typeof header !== 'string') {
    req.cookies = parsed;
    return parsed;
  }
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      parsed[key] = decodeURIComponent(val);
    } catch {
      parsed[key] = val;
    }
  }
  req.cookies = parsed;
  return parsed;
}

async function blacklistToken(token) {
  if (!token) return;
  tokenBlacklist.add(token);

  let ttlSec = 24 * 60 * 60;
  try {
    const decoded = jwt.decode(token);
    if (decoded && decoded.exp) {
      ttlSec = Math.max(60, decoded.exp - Math.floor(Date.now() / 1000) + 60);
    }
  } catch {
    // Keep default 24h TTL
  }

  // Persist revocation across replicas when Redis is connected
  await kvSet(hashTokenKey(token), '1', ttlSec).catch(() => {});

  // Unref timeout so Node test runner never hangs
  const t = setTimeout(() => {
    tokenBlacklist.delete(token);
  }, Math.min(ttlSec * 1000, 24 * 60 * 60 * 1000));
  if (typeof t.unref === 'function') t.unref();
}

async function isTokenBlacklisted(token) {
  if (!token) return false;
  if (tokenBlacklist.has(token)) return true;
  if (isRedisReady()) {
    const hit = await kvGet(hashTokenKey(token)).catch(() => null);
    if (hit) {
      tokenBlacklist.add(token);
      return true;
    }
  }
  return false;
}

async function authenticateToken(req, res, next) {
  const cookies = parseCookies(req);
  const authHeader = req.headers['authorization'];
  let token = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (cookies && cookies.token) {
    token = cookies.token;
  } else if (
    req.query && req.query.token &&
    // The browser EventSource API cannot set an Authorization header, so the
    // SSE stream endpoint alone accepts the token as a query parameter.
    req.originalUrl.split('?')[0] === '/api/v1/notifications/stream'
  ) {
    token = req.query.token;
  }

  if (!token) {
    req.user = null;
    return next();
  }

  try {
    if (await isTokenBlacklisted(token)) {
      req.user = null;
      return next();
    }
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    req.user = decoded;
    next();
  } catch (err) {
    req.user = null;
    next();
  }
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: 'AUTHENTICATION_REQUIRED',
      message: 'Access denied. Valid authentication token required.'
    });
  }
  next();
}

function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'AUTHENTICATION_REQUIRED',
        message: 'Access denied. Please authenticate.'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: 'INSUFFICIENT_PRIVILEGES',
        message: `Forbidden. Role '${req.user.role}' does not possess required privileges.`
      });
    }

    next();
  };
}

module.exports = {
  JWT_SECRET,
  parseCookies,
  blacklistToken,
  isTokenBlacklisted,
  authenticateToken,
  requireAuth,
  requireRole
};

