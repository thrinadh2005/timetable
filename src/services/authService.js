const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { db } = require('../config/database');
const { JWT_SECRET } = require('../middleware/auth');
const { logSecurityEvent } = require('../middleware/telemetry');
const { recordSessionOnChain } = require('./blockchainLedgerService');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';

/**
 * Resolves authoritative scope claims embedded into the session token:
 *  - DEAN  -> schoolId  (school-wide governance scope)
 *  - STUDENT -> sectionId (their enrolled timetable cohort)
 */
async function buildScopeClaims(user) {
  const claims = {};
  if (user.role === 'DEAN') {
    const row = await db.get('SELECT school_id FROM dean_school_assignments WHERE user_id = $1', [user.user_id]);
    if (row) claims.schoolId = row.school_id;
  } else if (user.role === 'STUDENT') {
    const row = await db.get('SELECT section_id FROM user_section_assignments WHERE user_id = $1', [user.user_id]);
    if (row) claims.sectionId = row.section_id;
  }
  return claims;
}

async function registerUser(data, ipAddress = '127.0.0.1') {
  const { fullName, pnrno, email, mobileNumber, role, departmentId, password, confirmPassword } = data;

  if (!fullName || !pnrno || !email || !role || !password) {
    throw new Error('All mandatory fields must be provided.');
  }

  if (password !== confirmPassword) {
    throw new Error('Password and confirmation password do not match.');
  }

  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters in length.');
  }

  const emailDomain = email.trim().toLowerCase().split('@')[1];
  if (!emailDomain || (emailDomain !== 'gmrit.edu.in' && emailDomain !== 'gmritdu.edu.in')) {
    logSecurityEvent('INVALID_REGISTRATION_DOMAIN', 'WARNING', `Registration attempt blocked for non-institutional domain: ${email}`, ipAddress, email);
    throw new Error('Registration is restricted to verified institutional email addresses (@gmrit.edu.in or @gmritdu.edu.in) only.');
  }

  const normPnr = pnrno.trim().toUpperCase();
  const normEmail = email.trim().toLowerCase();

  const existing = await db.get(
    'SELECT pnrno, email FROM users WHERE pnrno = $1 OR email = $2',
    [normPnr, normEmail]
  );
  if (existing) {
    logSecurityEvent('DUPLICATE_REGISTRATION_ATTEMPT', 'WARNING', `Student No / Staff ID: ${pnrno} or Email: ${email} already registered.`, ipAddress, email);
    throw new Error('An account with this Student No / Staff ID or Email is already registered in the system.');
  }

  const salt = bcrypt.genSaltSync(12);
  const passwordHash = bcrypt.hashSync(password, salt);
  const userId = `USR-${crypto.randomUUID().substring(0, 8).toUpperCase()}`;

  const requestedRole = String(role || 'STUDENT').trim().toUpperCase();
  if (requestedRole !== 'STUDENT') {
    logSecurityEvent(
      'RESTRICTED_ROLE_SELF_REGISTRATION',
      'WARNING',
      `Blocked public self-registration attempt for non-student role: ${requestedRole}`,
      ipAddress,
      email
    );
    throw new Error('Public registration is strictly restricted to Students. Faculty and staff accounts can only be registered by an Admin or Department Coordinator.');
  }

  const userRole = 'STUDENT';

  await db.run(
    `
      INSERT INTO users (user_id, pnrno, email, password_hash, full_name, mobile_number, role, department_id, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `,
    [
      userId,
      normPnr,
      normEmail,
      passwordHash,
      fullName.trim(),
      mobileNumber ? mobileNumber.trim() : null,
      userRole,
      departmentId || null,
      'ACTIVE'
    ]
  );

  logSecurityEvent('USER_REGISTERED', 'INFO', `User created: ${pnrno} (${userRole}) in Dept ${departmentId || 'GLOBAL'}`, ipAddress, email);

  return {
    userId,
    pnrno: normPnr,
    email: normEmail,
    fullName: fullName.trim(),
    role: userRole,
    departmentId
  };
}

async function loginUser(identifier, password, ipAddress = '127.0.0.1') {
  if (!identifier || !password) {
    throw new Error('Identifier and password are required.');
  }

  const idClean = identifier.trim();
  const user = await db.get(
    `
      SELECT * FROM users 
      WHERE LOWER(email) = LOWER($1) OR UPPER(pnrno) = UPPER($2)
    `,
    [idClean, idClean]
  );

  if (!user) {
    logSecurityEvent('LOGIN_FAILED_UNKNOWN_USER', 'WARNING', `Failed login attempt for identifier: ${idClean}`, ipAddress, idClean);
    throw new Error('Invalid institutional credentials. Please verify your Student No / Staff ID or Email.');
  }

  if (user.status !== 'ACTIVE') {
    logSecurityEvent('LOGIN_ATTEMPT_INACTIVE_ACCOUNT', 'WARNING', `Account ${user.pnrno} status is ${user.status}`, ipAddress, user.email);
    throw new Error(`Your account status is currently ${user.status}. Please contact the system administrator.`);
  }

  const passwordMatch = bcrypt.compareSync(password, user.password_hash);
  if (!passwordMatch) {
    logSecurityEvent('LOGIN_FAILED_BAD_PASSWORD', 'WARNING', `Incorrect password for user: ${user.pnrno}`, ipAddress, user.email);
    throw new Error('Invalid institutional credentials. Please verify your password.');
  }

  await db.run('UPDATE users SET last_login = NOW() WHERE user_id = $1', [user.user_id]);

  const scopeClaims = await buildScopeClaims(user);
  const tokenPayload = {
    userId: user.user_id,
    pnr: user.pnrno,
    pnrno: user.pnrno,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    departmentId: user.department_id,
    ...scopeClaims
  };

  const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

  let blockchainReceipt = null;
  try {
    blockchainReceipt = await recordSessionOnChain({
      user: tokenPayload,
      token,
      ip: ipAddress,
      userAgent: 'Portal Direct Sign-In'
    });
  } catch (e) {
    console.warn('Blockchain session recording warning:', e.message);
  }

  logSecurityEvent('LOGIN_SUCCESS', 'INFO', `Session established for ${user.pnrno} [${user.role}]`, ipAddress, user.email);

  return {
    token,
    user: tokenPayload,
    blockchainReceipt
  };
}

async function handleOAuthSSO(provider, profile, ipAddress = '127.0.0.1') {
  const { email } = profile;

  if (!email) {
    throw new Error('Identity provider did not return a verified email address.');
  }

  const emailClean = email.trim().toLowerCase();
  const user = await db.get('SELECT * FROM users WHERE LOWER(email) = $1', [emailClean]);

  if (!user) {
    logSecurityEvent('SSO_UNKNOWN_IDENTITY', 'WARNING', `SSO attempt for unregistered identity via ${provider}: ${emailClean}`, ipAddress, emailClean);
    throw new Error('No institutional account is linked to this identity. Please register or sign in with your credentials.');
  }

  if (user.status !== 'ACTIVE') {
    logSecurityEvent('SSO_INACTIVE_ACCOUNT', 'WARNING', `SSO attempt for ${user.status} account ${user.pnrno}`, ipAddress, emailClean);
    throw new Error(`Your account status is currently ${user.status}. Please contact the system administrator.`);
  }

  logSecurityEvent('SSO_LOGIN_SUCCESS', 'INFO', `Authenticated via ${provider}: ${emailClean}`, ipAddress, emailClean);

  await db.run('UPDATE users SET last_login = NOW() WHERE user_id = $1', [user.user_id]);

  const scopeClaims = await buildScopeClaims(user);
  const tokenPayload = {
    userId: user.user_id,
    pnr: user.pnrno,
    pnrno: user.pnrno,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    departmentId: user.department_id,
    authProvider: provider,
    ...scopeClaims
  };

  const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

  let blockchainReceipt = null;
  try {
    blockchainReceipt = await recordSessionOnChain({
      user: tokenPayload,
      token,
      ip: ipAddress,
      userAgent: `SSO Portal Sign-In (${provider})`
    });
  } catch (e) {
    console.warn('Blockchain session recording warning:', e.message);
  }

  return {
    token,
    user: tokenPayload,
    blockchainReceipt
  };
}

async function getUserProfile(userId, tokenClaims = {}) {
  const user = await db.get(
    `SELECT user_id, pnrno, email, full_name, mobile_number, role, department_id, status, created_at, last_login,
            bio, schedule_alerts, lab_booking_alerts
     FROM users WHERE user_id = $1`,
    [userId]
  );
  if (!user) {
    const err = new Error('User profile not found.');
    err.status = 404;
    throw err;
  }

  let departmentName = null;
  let hodName = null;
  let schoolId = tokenClaims.schoolId || null;
  if (user.department_id) {
    const dept = await db.get(
      'SELECT name, hod_name, school_id FROM departments WHERE department_id = $1',
      [user.department_id]
    );
    if (dept) {
      departmentName = dept.name;
      hodName = dept.hod_name;
      if (!schoolId) schoolId = dept.school_id;
    }
  } else if (user.role === 'DEAN' && !schoolId) {
    const deanMap = await db.get('SELECT school_id FROM dean_school_assignments WHERE user_id = $1', [user.user_id]);
    if (deanMap) schoolId = deanMap.school_id;
  }

  let schoolName = null;
  let deanName = null;
  if (schoolId) {
    const school = await db.get('SELECT name, dean_name FROM schools WHERE school_id = $1', [schoolId]);
    if (school) {
      schoolName = school.name;
      deanName = school.dean_name;
    }
  }

  let sectionId = tokenClaims.sectionId || null;
  let sectionName = null;
  let studentCount = null;
  let academicSession = null;
  let semesterId = null;
  let semesterNumber = null;
  let yearLabel = null;

  if (user.role === 'STUDENT') {
    if (!sectionId) {
      const assign = await db.get('SELECT section_id FROM user_section_assignments WHERE user_id = $1', [user.user_id]);
      if (assign) sectionId = assign.section_id;
    }
    if (sectionId) {
      const sec = await db.get(
        `SELECT s.section_id, s.section_name, s.semester_id, s.student_count, s.academic_session, sem.semester_number
         FROM sections s
         LEFT JOIN semesters sem ON s.semester_id = sem.semester_id
         WHERE s.section_id = $1`,
        [sectionId]
      );
      if (sec) {
        sectionName = sec.section_name;
        studentCount = sec.student_count ?? null;
        academicSession = sec.academic_session || null;
        semesterId = sec.semester_id;
        semesterNumber = sec.semester_number ?? null;
        if (semesterNumber) {
          const yr = Math.ceil(Number(semesterNumber) / 2);
          yearLabel = yr === 1 ? '1st Year' : yr === 2 ? '2nd Year' : yr === 3 ? '3rd Year' : `Year ${yr}`;
        }
      }
      if (!academicSession && user.department_id && semesterId) {
        const ver = await db.get(
          `SELECT academic_session FROM timetable_versions
           WHERE department_id = $1 AND semester_id = $2 AND status = 'PUBLISHED'
           ORDER BY version_id DESC LIMIT 1`,
          [user.department_id, semesterId]
        );
        if (ver?.academic_session) academicSession = ver.academic_session;
      }
    }
  }

  let staffId = null;
  let designation = null;
  let staffCategory = null;
  let labResponsibility = null;

  if (user.role !== 'STUDENT') {
    const staff = await db.get(
      `SELECT staff_id, designation, category, lab_responsibility FROM staff
       WHERE user_id = $1 OR UPPER(staff_id) = UPPER($2) OR LOWER(official_email) = LOWER($3)
       LIMIT 1`,
      [user.user_id, user.pnrno || '', user.email || '']
    );
    if (staff) {
      staffId = staff.staff_id;
      designation = staff.designation;
      staffCategory = staff.category;
      labResponsibility = staff.lab_responsibility || null;
    }
    if (user.role === 'NON_TEACHING_STAFF' && !labResponsibility && (staffId || user.pnrno)) {
      const custLabs = await db.all(
        `SELECT name FROM laboratories WHERE staff_incharge_id = $1 OR assistant_incharge_id = $1`,
        [staffId || user.pnrno]
      );
      if (custLabs.length > 0) {
        labResponsibility = `${custLabs.length} Assigned Lab(s): ${custLabs.slice(0, 2).map((l) => l.name).join(', ')}`;
      }
    }
  }

  return {
    userId: user.user_id,
    pnr: user.pnrno,
    email: user.email,
    fullName: user.full_name,
    mobileNumber: user.mobile_number || '',
    bio: user.bio || '',
    role: user.role,
    status: user.status,
    createdAt: user.created_at,
    lastLogin: user.last_login,
    departmentId: user.department_id,
    departmentName,
    hodName,
    schoolId,
    schoolName,
    deanName,
    sectionId,
    sectionName,
    studentCount,
    academicSession,
    semesterId,
    semesterNumber,
    yearLabel,
    staffId,
    designation,
    staffCategory,
    labResponsibility,
    preferences: {
      scheduleAlerts: user.schedule_alerts !== false && user.schedule_alerts !== 0,
      labBookingAlerts: user.lab_booking_alerts !== false && user.lab_booking_alerts !== 0
    }
  };
}

async function updateUserProfile(userId, payload = {}, tokenClaims = {}, ipAddress = '127.0.0.1') {
  const existing = await db.get('SELECT * FROM users WHERE user_id = $1', [userId]);
  if (!existing) {
    const err = new Error('User profile not found.');
    err.status = 404;
    throw err;
  }

  let nextFullName = existing.full_name;
  if (payload.fullName !== undefined) {
    const cleanedName = String(payload.fullName || '').replace(/\s+/g, ' ').trim();
    if (cleanedName.length < 2 || cleanedName.length > 100) {
      const err = new Error('Full name must be between 2 and 100 characters.');
      err.status = 400;
      throw err;
    }
    nextFullName = cleanedName;
  }

  let nextMobile = existing.mobile_number;
  if (payload.mobileNumber !== undefined) {
    const rawMob = payload.mobileNumber === null ? '' : String(payload.mobileNumber).trim();
    if (rawMob && !/^[+0-9\s()-]{7,20}$/.test(rawMob)) {
      const err = new Error('Please enter a valid contact mobile number (7 to 20 digits/characters).');
      err.status = 400;
      throw err;
    }
    nextMobile = rawMob || null;
  }

  let nextBio = existing.bio || null;
  if (payload.bio !== undefined) {
    const rawBio = payload.bio === null ? '' : String(payload.bio).trim();
    if (rawBio.length > 300) {
      const err = new Error('Academic bio / summary must be 300 characters or fewer.');
      err.status = 400;
      throw err;
    }
    nextBio = rawBio || null;
  }

  const nextScheduleAlerts =
    payload.scheduleAlerts !== undefined
      ? Boolean(payload.scheduleAlerts)
      : existing.schedule_alerts !== false && existing.schedule_alerts !== 0;

  const nextLabBookingAlerts =
    payload.labBookingAlerts !== undefined
      ? Boolean(payload.labBookingAlerts)
      : existing.lab_booking_alerts !== false && existing.lab_booking_alerts !== 0;

  await db.run(
    `UPDATE users
     SET full_name = $1, mobile_number = $2, bio = $3, schedule_alerts = $4, lab_booking_alerts = $5
     WHERE user_id = $6`,
    [nextFullName, nextMobile, nextBio, nextScheduleAlerts, nextLabBookingAlerts, userId]
  );

  // Sync display name in staff directory if this account has a linked staff row
  if (existing.role !== 'STUDENT' && existing.pnrno) {
    try {
      await db.run(
        `UPDATE staff SET full_name = $1 WHERE user_id = $2 OR UPPER(staff_id) = UPPER($3)`,
        [nextFullName, userId, existing.pnrno]
      );
    } catch {
      // Ignore if staff row does not exist
    }
  }

  logSecurityEvent('PROFILE_UPDATED', 'INFO', `User ${existing.pnrno} updated personal profile settings`, ipAddress, existing.email);

  const scopeClaims = await buildScopeClaims(existing);
  const refreshedUser = {
    userId: existing.user_id,
    pnr: existing.pnrno,
    pnrno: existing.pnrno,
    email: existing.email,
    fullName: nextFullName,
    role: existing.role,
    departmentId: existing.department_id,
    status: existing.status,
    ...scopeClaims
  };
  const refreshedToken = jwt.sign(refreshedUser, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  const profile = await getUserProfile(userId, { ...tokenClaims, ...scopeClaims });

  return {
    profile,
    user: refreshedUser,
    token: refreshedToken
  };
}

module.exports = {
  registerUser,
  loginUser,
  handleOAuthSSO,
  getUserProfile,
  updateUserProfile
};
