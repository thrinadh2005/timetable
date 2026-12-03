const express = require('express');
const router = express.Router();
const { registerUser, loginUser, handleOAuthSSO } = require('../services/authService');
const { requireAuth, blacklistToken } = require('../middleware/auth');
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

  if (identifier && checkIdentifierLockout(identifier).locked) {
    return res.status(429).json({
      success: false,
      error: 'ACCOUNT_TEMPORARILY_LOCKED',
      message: 'Too many failed sign-in attempts. Please wait 5 minutes before trying again.'
    });
  }

  try {
    const result = await loginUser(identifier, password, ip);
    if (identifier) resetLoginAttempts(identifier);
    res.json({
      success: true,
      message: 'Authentication successful.',
      data: result
    });
  } catch (err) {
    if (identifier) recordFailedLoginAttempt(identifier);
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
    res.json({
      success: true,
      message: 'Google Single Sign-On successful.',
      data: result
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
    res.json({
      success: true,
      message: 'Microsoft Entra ID Single Sign-On successful.',
      data: result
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

  if (checkIdentifierLockout(lockKey).locked) {
    return res.status(429).json({
      success: false,
      error: 'OTP_TEMPORARILY_LOCKED',
      message: 'Too many incorrect verification attempts. Please request a new recovery code.'
    });
  }

  try {
    const result = await verifyOtpCode(req.body.resetToken, req.body.otp, ip);
    resetLoginAttempts(lockKey);
    res.json({
      success: true,
      message: result.message,
      data: result,
      ...result
    });
  } catch (err) {
    recordFailedLoginAttempt(lockKey);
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

router.post('/logout', (req, res) => {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    blacklistToken(token);
  }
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

// Complete Authenticated User Profile (Student Academic Enrollment / Staff Directory / Preferences)
router.get('/profile', requireAuth, async (req, res) => {
  try {
    const { db } = require('../config/database');
    const userRow = await db.get(
      `SELECT u.user_id, u.pnrno, u.email, u.full_name, u.mobile_number, u.role, u.department_id, u.status, u.created_at, u.last_login,
              d.name AS department_name, d.hod_name, d.contact_email AS department_email,
              COALESCE(dsa.school_id, d.school_id) AS school_id,
              sc.name AS school_name, sc.dean_name, sc.dean_email,
              usa.section_id, sec.section_name, sec.student_count, sec.academic_session,
              sec.semester_id, sem.semester_number, ay.year_label,
              st.staff_id, st.designation, st.category AS staff_category, st.lab_responsibility,
              COALESCE(pref.schedule_alerts, 1) AS schedule_alerts,
              COALESCE(pref.lab_booking_alerts, 1) AS lab_booking_alerts
       FROM users u
       LEFT JOIN departments d ON d.department_id = u.department_id
       LEFT JOIN dean_school_assignments dsa ON dsa.user_id = u.user_id
       LEFT JOIN schools sc ON sc.school_id = COALESCE(dsa.school_id, d.school_id)
       LEFT JOIN user_section_assignments usa ON usa.user_id = u.user_id
       LEFT JOIN sections sec ON sec.section_id = usa.section_id
       LEFT JOIN semesters sem ON sem.semester_id = sec.semester_id
       LEFT JOIN academic_years ay ON ay.year_id = sem.year_id
       LEFT JOIN staff st ON st.user_id = u.user_id OR st.staff_id = u.pnrno
       LEFT JOIN user_preferences pref ON pref.user_id = u.user_id
       WHERE u.user_id = $1`,
      [req.user.userId]
    );
    if (!userRow) {
      return res.status(404).json({ success: false, message: 'User profile not found.' });
    }

    const [bookingStats, unreadStats] = await Promise.all([
      db.get(
        `SELECT COUNT(*)::int AS total_requests,
                COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0)::int AS pending_requests,
                COALESCE(SUM(CASE WHEN status IN ('CONFIRMED', 'APPROVED') THEN 1 ELSE 0 END), 0)::int AS approved_requests
         FROM lab_bookings
         WHERE booked_by_user_id = $1`,
        [req.user.userId]
      ),
      db.get(
        `SELECT COUNT(*)::int AS unread_count FROM notifications WHERE recipient_user_id = $1 AND is_read = 0`,
        [req.user.userId]
      ),
    ]);

    res.json({
      success: true,
      data: {
        userId: userRow.user_id,
        pnr: userRow.pnrno,
        email: userRow.email,
        fullName: userRow.full_name,
        mobileNumber: userRow.mobile_number || '',
        role: userRow.role,
        status: userRow.status,
        createdAt: userRow.created_at,
        lastLogin: userRow.last_login,
        departmentId: userRow.department_id,
        departmentName: userRow.department_name || userRow.department_id || null,
        hodName: userRow.hod_name || null,
        departmentEmail: userRow.department_email || null,
        schoolId: userRow.school_id || req.user.schoolId || null,
        schoolName: userRow.school_name || null,
        deanName: userRow.dean_name || null,
        deanEmail: userRow.dean_email || null,
        sectionId: userRow.section_id || req.user.sectionId || null,
        sectionName: userRow.section_name || null,
        studentCount: userRow.student_count ?? null,
        academicSession: userRow.academic_session || '2026-27',
        semesterId: userRow.semester_id || null,
        semesterNumber: userRow.semester_number ?? null,
        yearLabel: userRow.year_label || null,
        staffId: userRow.staff_id || null,
        designation: userRow.designation || null,
        staffCategory: userRow.staff_category || null,
        labResponsibility: userRow.lab_responsibility || null,
        preferences: {
          scheduleAlerts: Number(userRow.schedule_alerts) === 1,
          labBookingAlerts: Number(userRow.lab_booking_alerts) === 1,
        },
        activitySummary: {
          totalLabRequests: Number(bookingStats?.total_requests || 0),
          pendingLabRequests: Number(bookingStats?.pending_requests || 0),
          approvedLabRequests: Number(bookingStats?.approved_requests || 0),
          unreadNotifications: Number(unreadStats?.unread_count || 0),
        },
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update Authenticated User Personal Contact & Alert Preferences (RBAC & Cohort fields remain immutable)
router.patch('/profile', requireAuth, rateLimiter(20, 60000), async (req, res) => {
  try {
    const { db } = require('../config/database');
    const body = req.body || {};

    // Never allow self-escalation or cohort tampering through profile settings
    const forbiddenFields = ['role', 'departmentId', 'department_id', 'sectionId', 'section_id', 'pnr', 'pnrno', 'email', 'status'];
    for (const k of forbiddenFields) {
      if (Object.prototype.hasOwnProperty.call(body, k)) {
        return res.status(403).json({
          success: false,
          error: 'IMMUTABLE_GOVERNANCE_FIELD',
          message: `Institutional field "${k}" cannot be self-modified.`,
        });
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'mobileNumber')) {
      const cleaned = String(body.mobileNumber || '').trim();
      if (cleaned && !/^\+?[0-9\s-]{7,18}$/.test(cleaned)) {
        return res.status(400).json({
          success: false,
          message: 'Please enter a valid contact mobile number (7 to 15 digits).',
        });
      }
      await db.run('UPDATE users SET mobile_number = $1 WHERE user_id = $2', [cleaned || null, req.user.userId]);
    }

    if (
      Object.prototype.hasOwnProperty.call(body, 'scheduleAlerts') ||
      Object.prototype.hasOwnProperty.call(body, 'labBookingAlerts')
    ) {
      const existingPref = await db.get('SELECT schedule_alerts, lab_booking_alerts FROM user_preferences WHERE user_id = $1', [req.user.userId]);
      const nextSchedule = Object.prototype.hasOwnProperty.call(body, 'scheduleAlerts')
        ? (body.scheduleAlerts ? 1 : 0)
        : (existingPref ? Number(existingPref.schedule_alerts) : 1);
      const nextLab = Object.prototype.hasOwnProperty.call(body, 'labBookingAlerts')
        ? (body.labBookingAlerts ? 1 : 0)
        : (existingPref ? Number(existingPref.lab_booking_alerts) : 1);

      await db.run(
        `INSERT INTO user_preferences (user_id, schedule_alerts, lab_booking_alerts, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (user_id) DO UPDATE
         SET schedule_alerts = EXCLUDED.schedule_alerts,
             lab_booking_alerts = EXCLUDED.lab_booking_alerts,
             updated_at = NOW()`,
        [req.user.userId, nextSchedule, nextLab]
      );
    }

    res.json({
      success: true,
      message: 'Personal contact and notification preferences saved.',
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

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
    const user = await db.get('SELECT user_id, password_hash FROM users WHERE user_id = $1', [req.user.userId]);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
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
