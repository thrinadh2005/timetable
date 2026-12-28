const express = require('express');
const router = express.Router();
const {
  registerUser,
  loginUser,
  handleOAuthSSO,
  rotateRefreshToken,
  revokeRefreshToken,
  getUserProfile,
  updateUserProfile
} = require('../services/authService');
const { requireAuth, blacklistToken, parseCookies } = require('../middleware/auth');

const REFRESH_COOKIE_NAME = 'gmritdu_refresh_token';
const REFRESH_MAX_AGE_MS = Math.max(1, Number(process.env.JWT_REFRESH_DAYS || 7)) * 24 * 60 * 60 * 1000;

function resolveCookiePolicy(req) {
  const isHttps = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
  const originHeader = req.headers.origin;
  let isCrossSiteHttps = process.env.CROSS_SITE_COOKIES === 'true' && isHttps;
  if (!isCrossSiteHttps && isHttps && originHeader) {
    try {
      const originHost = new URL(originHeader).host;
      const reqHost = req.get('host');
      if (originHost && reqHost && originHost !== reqHost) {
        isCrossSiteHttps = true;
      }
    } catch {
      // Ignore malformed Origin header
    }
  }
  return {
    httpOnly: true,
    sameSite: isCrossSiteHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/api/v1/auth'
  };
}

function setRefreshCookie(res, req, refreshToken) {
  if (!refreshToken) return;
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...resolveCookiePolicy(req),
    maxAge: REFRESH_MAX_AGE_MS
  });
}

function clearRefreshCookie(res, req) {
  res.clearCookie(REFRESH_COOKIE_NAME, resolveCookiePolicy(req));
}

function sanitizeAuthResponse(result) {
  const { refreshToken: _omitted, ...publicResult } = result || {};
  return publicResult;
}
const { rateLimiter, checkIdentifierLockout, recordFailedLoginAttempt, resetLoginAttempts } = require('../middleware/security');

// Rate limit authentication attempts
router.post('/register', rateLimiter(20, 60000), async (req, res) => {
  try {
    const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
    const result = await registerUser(req.body, ip);
    res.status(201).json({
      success: true,
      message: 'Account registered successfully. You may now log in.',
      data: result
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: 'REGISTRATION_ERROR',
      message: err.message
    });
  }
});

router.post('/login', rateLimiter(30, 60000), async (req, res) => {
  const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
  const { identifier, password } = req.body || {};

  if (identifier && (await checkIdentifierLockout(identifier)).locked) {
    return res.status(429).json({
      success: false,
      error: 'ACCOUNT_TEMPORARILY_LOCKED',
      message: 'Too many failed sign-in attempts. Please wait 5 minutes before trying again.'
    });
  }

  try {
    const result = await loginUser(identifier, password, ip);
    if (identifier) await resetLoginAttempts(identifier);
    setRefreshCookie(res, req, result.refreshToken);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      message: 'Authentication successful.',
      data: sanitizeAuthResponse(result)
    });
  } catch (err) {
    if (identifier) await recordFailedLoginAttempt(identifier);
    res.status(401).json({
      success: false,
      error: 'AUTHENTICATION_FAILED',
      message: err.message
    });
  }
});

// Helper: Verify OAuth ID token when provider credentials are configured.
// Blind email-only SSO login without cryptographic verification is strictly forbidden.
async function verifyOAuthToken(provider, reqBody) {
  const { idToken, credential } = reqBody || {};
  const token = idToken || credential;
  if (!token || typeof token !== 'string') {
    const err = new Error(`Verified ${provider} OAuth ID token is required. Blind email-based SSO is disabled per institutional security policy.`);
    err.status = 403;
    throw err;
  }

  if (provider === 'GOOGLE') {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      const err = new Error('Google Workspace SSO is not configured on this server (GOOGLE_CLIENT_ID missing). Sign in with institutional credentials.');
      err.status = 503;
      throw err;
    }
    const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
    if (!resp.ok) {
      const err = new Error('Google ID token verification failed.');
      err.status = 401;
      throw err;
    }
    const claims = await resp.json();
    if (claims.aud !== clientId || claims.email_verified !== 'true') {
      const err = new Error('Google ID token audience or email verification check failed.');
      err.status = 401;
      throw err;
    }
    return { email: claims.email, fullName: claims.name, sub: claims.sub };
  }

  const err = new Error(`${provider} OAuth token verification is not enabled on this deployment. Sign in with institutional credentials.`);
  err.status = 403;
  throw err;
}

// Single Sign-On (Google Workspace)
router.post('/sso/google', rateLimiter(20, 60000), async (req, res) => {
  try {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    const verifiedProfile = await verifyOAuthToken('GOOGLE', req.body);
    const result = await handleOAuthSSO('GOOGLE', verifiedProfile, ip);
    setRefreshCookie(res, req, result.refreshToken);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      message: 'Google Single Sign-On successful.',
      data: sanitizeAuthResponse(result)
    });
  } catch (err) {
    res.status(err.status || 403).json({
      success: false,
      error: 'SSO_ERROR',
      message: err.message
    });
  }
});

// Single Sign-On (Microsoft Entra ID / Office 365)
router.post('/sso/microsoft', rateLimiter(20, 60000), async (req, res) => {
  try {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    const verifiedProfile = await verifyOAuthToken('MICROSOFT', req.body);
    const result = await handleOAuthSSO('MICROSOFT', verifiedProfile, ip);
    setRefreshCookie(res, req, result.refreshToken);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      message: 'Microsoft Entra ID Single Sign-On successful.',
      data: sanitizeAuthResponse(result)
    });
  } catch (err) {
    res.status(err.status || 403).json({
      success: false,
      error: 'SSO_ERROR',
      message: err.message
    });
  }
});

// Password Recovery Multi-Variant Endpoints
const { initiateRecovery, verifyOtpCode, resetPassword } = require('../services/passwordRecoveryService');

router.post('/recovery/initiate', rateLimiter(20, 60000), async (req, res) => {
  try {
    const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
    const result = await initiateRecovery(req.body, ip);
    res.json({
      success: true,
      message: result.message,
      data: {
        resetToken: result.resetToken,
        maskedEmail: result.maskedEmail,
        demoOtpCode: result.demoOtp,
        verifiedUser: result.user,
        authorizedAdmin: result.admin
      },
      ...result
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: 'RECOVERY_INITIATE_FAILED',
      message: err.message
    });
  }
});

router.post('/recovery/verify-otp', rateLimiter(20, 60000), async (req, res) => {
  const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
  const lockKey = `otp:${req.body && req.body.resetToken ? req.body.resetToken : ip}`;

  if ((await checkIdentifierLockout(lockKey)).locked) {
    return res.status(429).json({
      success: false,
      error: 'OTP_TEMPORARILY_LOCKED',
      message: 'Too many incorrect verification attempts. Please request a new recovery code.'
    });
  }

  try {
    const result = await verifyOtpCode(req.body.resetToken, req.body.otp, ip);
    await resetLoginAttempts(lockKey);
    res.json({
      success: true,
      message: result.message,
      data: result,
      ...result
    });
  } catch (err) {
    await recordFailedLoginAttempt(lockKey);
    res.status(400).json({
      success: false,
      error: 'OTP_VERIFICATION_FAILED',
      message: err.message
    });
  }
});

router.post('/recovery/reset-password', rateLimiter(20, 60000), async (req, res) => {
  try {
    const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
    const result = await resetPassword(req.body.resetToken, req.body.newPassword, req.body.confirmPassword, ip);
    res.json({
      success: true,
      message: result.message,
      data: result,
      ...result
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: 'PASSWORD_RESET_FAILED',
      message: err.message
    });
  }
});

// Rotating Refresh Token Exchange (uses HttpOnly cookie)
router.post('/refresh', rateLimiter(60, 60000), async (req, res) => {
  try {
    const cookies = parseCookies(req);
    const rawRefreshToken = cookies[REFRESH_COOKIE_NAME];
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || 'Portal Client';

    const rotated = await rotateRefreshToken(rawRefreshToken, ip, userAgent);
    setRefreshCookie(res, req, rotated.refreshToken);
    res.setHeader('Cache-Control', 'no-store');

    const payload = sanitizeAuthResponse(rotated);
    res.json({
      success: true,
      message: 'Access session refreshed.',
      data: payload,
      ...payload
    });
  } catch (err) {
    clearRefreshCookie(res, req);
    res.status(err.status || 401).json({
      success: false,
      error: err.code || 'REFRESH_FAILED',
      message: err.message
    });
  }
});

router.post('/logout', async (req, res) => {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    await blacklistToken(token);
  }
  const cookies = parseCookies(req);
  if (cookies[REFRESH_COOKIE_NAME]) {
    await revokeRefreshToken(cookies[REFRESH_COOKIE_NAME]);
  }
  clearRefreshCookie(res, req);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    success: true,
    message: 'Session terminated and token invalidated on server.'
  });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({
    success: true,
    data: req.user
  });
});

// Authenticated User Profile Read & Personal Details Edit (role/dept/pnr remain immutable)
router.get('/profile', requireAuth, async (req, res) => {
  try {
    const profile = await getUserProfile(req.user.userId, req.user);
    res.json({
      success: true,
      data: profile
    });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      error: 'PROFILE_FETCH_ERROR',
      message: err.message
    });
  }
});

async function handleProfileUpdate(req, res) {
  try {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    const result = await updateUserProfile(req.user.userId, req.body || {}, req.user, ip);
    res.json({
      success: true,
      message: 'Personal profile and preferences saved successfully.',
      data: result.profile,
      token: result.token,
      user: result.user
    });
  } catch (err) {
    res.status(err.status || 400).json({
      success: false,
      error: 'PROFILE_UPDATE_FAILED',
      message: err.message
    });
  }
}

router.patch('/profile', requireAuth, rateLimiter(30, 60000), handleProfileUpdate);
router.put('/profile', requireAuth, rateLimiter(30, 60000), handleProfileUpdate);

// Authenticated User Password Change
router.post('/change-password', requireAuth, rateLimiter(15, 60000), async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ success: false, message: 'Current password, new password, and confirmation are required.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New password and confirmation do not match.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'New password must be at least 8 characters long.' });
    }

    const { db } = require('../config/database');
    const bcrypt = require('bcryptjs');
    const user = await db.get('SELECT user_id, pnrno, role, password_hash FROM users WHERE user_id = $1', [req.user.userId]);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }
    if (user.role === 'STUDENT' && /^STUDENT-[A-Z0-9]+$/i.test(String(user.pnrno || ''))) {
      return res.status(403).json({
        success: false,
        error: 'SHARED_PORTAL_PASSWORD_LOCKED',
        message: 'Shared department student portal passwords cannot be changed by students so classmates keep access. Contact your HOD or Admin if needed.'
      });
    }

    const matches = await bcrypt.compare(currentPassword, user.password_hash);
    if (!matches) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const salt = await bcrypt.genSalt(12);
    const newHash = await bcrypt.hash(newPassword, salt);
    await db.run('UPDATE users SET password_hash = $1 WHERE user_id = $2', [newHash, user.user_id]);

    res.json({
      success: true,
      message: 'Password changed successfully.'
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

module.exports = router;
