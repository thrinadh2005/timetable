const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { db } = require('../config/database');
const { JWT_SECRET } = require('../middleware/auth');
const { logSecurityEvent } = require('../middleware/telemetry');
const { recordSessionOnChain } = require('./blockchainLedgerService');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';
const JWT_REFRESH_DAYS = Math.max(1, Number(process.env.JWT_REFRESH_DAYS || 7));

function hashRefreshToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

async function issueRefreshToken(tokenPayload, ipAddress = '127.0.0.1', userAgent = 'Portal Client', familyId = null) {
  const tokenId = `RTK-${crypto.randomUUID().toUpperCase()}`;
  const activeFamilyId = familyId || `FAM-${crypto.randomUUID().toUpperCase()}`;
  const refreshToken = `rt_${crypto.randomBytes(48).toString('hex')}`;
  const tokenHash = hashRefreshToken(refreshToken);
  const expiresAt = new Date(Date.now() + JWT_REFRESH_DAYS * 24 * 60 * 60 * 1000).toISOString();

  await db.run(
    `
      INSERT INTO user_refresh_tokens (token_id, user_id, token_hash, family_id, claims_json, user_agent, ip_address, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `,
    [
      tokenId,
      tokenPayload.userId,
      tokenHash,
      activeFamilyId,
      JSON.stringify(tokenPayload),
      userAgent ? String(userAgent).slice(0, 240) : null,
      ipAddress,
      expiresAt
    ]
  );

  return {
    tokenId,
    familyId: activeFamilyId,
    refreshToken,
    expiresAt
  };
}

async function rotateRefreshToken(rawRefreshToken, ipAddress = '127.0.0.1', userAgent = 'Portal Client') {
  if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
    const err = new Error('Refresh token is missing.');
    err.status = 401;
    err.code = 'MISSING_REFRESH_TOKEN';
    throw err;
  }

  const tokenHash = hashRefreshToken(rawRefreshToken);
  const existing = await db.get(
    `
      SELECT rt.*, u.user_id AS u_user_id, u.pnrno, u.email, u.full_name, u.role,
             u.department_id, u.status AS user_status, u.student_roll_no
      FROM user_refresh_tokens rt
      JOIN users u ON rt.user_id = u.user_id
      WHERE rt.token_hash = $1
      LIMIT 1
    `,
    [tokenHash]
  );

  if (!existing) {
    const err = new Error('Refresh session not found or invalidated.');
    err.status = 401;
    err.code = 'INVALID_REFRESH_TOKEN';
    throw err;
  }

  // Token reuse detection: revoke the entire family immediately if a rotated token is replayed.
  if (existing.revoked_at) {
    await db.run(
      'UPDATE user_refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL',
      [existing.family_id]
    );
    logSecurityEvent(
      'REFRESH_TOKEN_REUSE_DETECTED',
      'CRITICAL',
      `Replay detected on rotated refresh token family ${existing.family_id} for ${existing.pnrno}`,
      ipAddress,
      existing.email
    );
    const err = new Error('Session security alert: previously rotated token reused. Please sign in again.');
    err.status = 401;
    err.code = 'REFRESH_TOKEN_REUSE_DETECTED';
    throw err;
  }

  if (new Date(existing.expires_at) <= new Date() || existing.user_status !== 'ACTIVE') {
    await db.run('UPDATE user_refresh_tokens SET revoked_at = NOW() WHERE token_id = $1', [existing.token_id]);
    const err = new Error('Session expired or account inactive. Please sign in again.');
    err.status = 401;
    err.code = 'REFRESH_TOKEN_EXPIRED';
    throw err;
  }

  const priorClaims = typeof existing.claims_json === 'string'
    ? JSON.parse(existing.claims_json || '{}')
    : (existing.claims_json || {});

  const scopeClaims = await buildScopeClaims({
    user_id: existing.user_id,
    role: existing.role,
    student_roll_no: existing.student_roll_no
  });

  const isSharedDeptStudent = existing.role === 'STUDENT' && /^STUDENT-[A-Z0-9]+$/i.test(String(existing.pnrno || ''));
  const tokenPayload = {
    userId: existing.user_id,
    pnr: existing.pnrno,
    pnrno: existing.pnrno,
    email: existing.email,
    fullName: isSharedDeptStudent && priorClaims.fullName ? priorClaims.fullName : existing.full_name,
    role: existing.role,
    departmentId: isSharedDeptStudent && priorClaims.departmentId ? priorClaims.departmentId : existing.department_id,
    ...scopeClaims,
    ...(isSharedDeptStudent ? priorClaims : {})
  };

  const nextTokenId = `RTK-${crypto.randomUUID().toUpperCase()}`;
  const nextRefreshToken = `rt_${crypto.randomBytes(48).toString('hex')}`;
  const nextTokenHash = hashRefreshToken(nextRefreshToken);
  const nextExpiresAt = new Date(Date.now() + JWT_REFRESH_DAYS * 24 * 60 * 60 * 1000).toISOString();

  await db.transaction(async (tx) => {
    await tx.run(
      'UPDATE user_refresh_tokens SET revoked_at = NOW(), replaced_by_token_id = $1 WHERE token_id = $2',
      [nextTokenId, existing.token_id]
    );
    await tx.run(
      `
        INSERT INTO user_refresh_tokens (token_id, user_id, token_hash, family_id, claims_json, user_agent, ip_address, expires_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `,
      [
        nextTokenId,
        existing.user_id,
        nextTokenHash,
        existing.family_id,
        JSON.stringify(tokenPayload),
        userAgent ? String(userAgent).slice(0, 240) : existing.user_agent,
        ipAddress,
        nextExpiresAt
      ]
    );
  });

  const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  return {
    token,
    expiresIn: JWT_EXPIRES_IN,
    user: tokenPayload,
    refreshToken: nextRefreshToken
  };
}

async function revokeRefreshToken(rawRefreshToken) {
  if (!rawRefreshToken) return;
  const tokenHash = hashRefreshToken(rawRefreshToken);
  await db.run(
    'UPDATE user_refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL',
    [tokenHash]
  ).catch(() => {});
}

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
    if (user.student_roll_no) claims.rollNumber = user.student_roll_no;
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
  const refreshSession = await issueRefreshToken(tokenPayload, ipAddress, 'Portal Direct Sign-In').catch(() => null);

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
    expiresIn: JWT_EXPIRES_IN,
    refreshToken: refreshSession ? refreshSession.refreshToken : null,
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
  const refreshSession = await issueRefreshToken(tokenPayload, ipAddress, `SSO Portal Sign-In (${provider})`).catch(() => null);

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
    expiresIn: JWT_EXPIRES_IN,
    refreshToken: refreshSession ? refreshSession.refreshToken : null,
    user: tokenPayload,
    blockchainReceipt
  };
}

async function getUserProfile(userId, tokenClaims = {}) {
  const user = await db.get(
    `SELECT user_id, pnrno, student_roll_no, email, full_name, mobile_number, role, department_id, status, created_at, last_login,
            bio, schedule_alerts, lab_booking_alerts
     FROM users WHERE user_id = $1`,
    [userId]
  );
  if (!user) {
    const err = new Error('User profile not found.');
    err.status = 404;
    throw err;
  }

  const isSharedDeptStudent = user.role === 'STUDENT' && /^STUDENT-[A-Z0-9]+$/i.test(String(user.pnrno || ''));
  const effectiveDeptId = user.role === 'STUDENT' && tokenClaims.departmentId ? tokenClaims.departmentId : user.department_id;
  const effectiveFullName = user.role === 'STUDENT' && tokenClaims.fullName ? tokenClaims.fullName : user.full_name;
  const effectiveRollNumber =
    user.role === 'STUDENT'
      ? tokenClaims.rollNumber || user.student_roll_no || user.pnrno
      : user.pnrno;
  const effectiveMobile =
    isSharedDeptStudent && tokenClaims.mobileNumber !== undefined ? tokenClaims.mobileNumber : (user.mobile_number || '');
  const effectiveBio =
    isSharedDeptStudent && tokenClaims.bio !== undefined ? tokenClaims.bio : (user.bio || '');
  const effectiveScheduleAlerts =
    isSharedDeptStudent && tokenClaims.scheduleAlerts !== undefined
      ? Boolean(tokenClaims.scheduleAlerts)
      : (user.schedule_alerts !== false && user.schedule_alerts !== 0);
  const effectiveLabBookingAlerts =
    isSharedDeptStudent && tokenClaims.labBookingAlerts !== undefined
      ? Boolean(tokenClaims.labBookingAlerts)
      : (user.lab_booking_alerts !== false && user.lab_booking_alerts !== 0);

  let departmentName = null;
  let hodName = null;
  let schoolId = tokenClaims.schoolId || null;
  if (effectiveDeptId) {
    const dept = await db.get(
      'SELECT name, hod_name, school_id FROM departments WHERE department_id = $1',
      [effectiveDeptId]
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
      } else if (sectionId.includes('-')) {
        const parts = sectionId.split('-');
        semesterId = parts[1] || 'SEM_3';
        sectionName = parts.slice(2).join('-') || 'A';
        const parsedNum = Number(String(semesterId).replace('SEM_', ''));
        if (!Number.isNaN(parsedNum) && parsedNum >= 1 && parsedNum <= 8) {
          semesterNumber = parsedNum;
        }
      }
      if (semesterNumber) {
        const yr = Math.ceil(Number(semesterNumber) / 2);
        yearLabel = yr === 1 ? '1st Year' : yr === 2 ? '2nd Year' : yr === 3 ? '3rd Year' : `Year ${yr}`;
      }
      if (!academicSession && effectiveDeptId && semesterId) {
        const ver = await db.get(
          `SELECT academic_session FROM timetable_versions
           WHERE department_id = $1 AND semester_id = $2 AND status = 'PUBLISHED'
           ORDER BY version_id DESC LIMIT 1`,
          [effectiveDeptId, semesterId]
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
    rollNumber: effectiveRollNumber,
    isSharedPortalAccount: isSharedDeptStudent,
    email: user.email,
    fullName: effectiveFullName,
    mobileNumber: effectiveMobile || '',
    bio: effectiveBio || '',
    role: user.role,
    status: user.status,
    createdAt: user.created_at,
    lastLogin: user.last_login,
    departmentId: effectiveDeptId,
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
      scheduleAlerts: effectiveScheduleAlerts,
      labBookingAlerts: effectiveLabBookingAlerts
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

  const isSharedDeptStudent = existing.role === 'STUDENT' && /^STUDENT-[A-Z0-9]+$/i.test(String(existing.pnrno || ''));

  let nextFullName = isSharedDeptStudent && tokenClaims.fullName ? tokenClaims.fullName : existing.full_name;
  if (payload.fullName !== undefined) {
    const cleanedName = String(payload.fullName || '').replace(/\s+/g, ' ').trim();
    if (cleanedName.length < 2 || cleanedName.length > 100) {
      const err = new Error('Full name must be between 2 and 100 characters.');
      err.status = 400;
      throw err;
    }
    nextFullName = cleanedName;
  }

  let nextMobile =
    isSharedDeptStudent && tokenClaims.mobileNumber !== undefined ? tokenClaims.mobileNumber : existing.mobile_number;
  if (payload.mobileNumber !== undefined) {
    const rawMob = payload.mobileNumber === null ? '' : String(payload.mobileNumber).trim();
    if (rawMob && !/^[+0-9\s()-]{7,20}$/.test(rawMob)) {
      const err = new Error('Please enter a valid contact mobile number (7 to 20 digits/characters).');
      err.status = 400;
      throw err;
    }
    nextMobile = rawMob || null;
  }

  let nextBio = isSharedDeptStudent && tokenClaims.bio !== undefined ? tokenClaims.bio : (existing.bio || null);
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
      : isSharedDeptStudent && tokenClaims.scheduleAlerts !== undefined
        ? Boolean(tokenClaims.scheduleAlerts)
        : existing.schedule_alerts !== false && existing.schedule_alerts !== 0;

  const nextLabBookingAlerts =
    payload.labBookingAlerts !== undefined
      ? Boolean(payload.labBookingAlerts)
      : isSharedDeptStudent && tokenClaims.labBookingAlerts !== undefined
        ? Boolean(tokenClaims.labBookingAlerts)
        : existing.lab_booking_alerts !== false && existing.lab_booking_alerts !== 0;

  let nextRollNo =
    isSharedDeptStudent && tokenClaims.rollNumber ? tokenClaims.rollNumber : (existing.student_roll_no || null);
  let nextDepartmentId =
    isSharedDeptStudent && tokenClaims.departmentId ? tokenClaims.departmentId : existing.department_id;
  let nextSectionId = tokenClaims.sectionId || null;

  // Students (especially on unified shared department logins like STUDENT-CSE) can update their personal
  // Registration/Roll No, Department, Year/Semester, and Section/Cohort while role & account login ID remain locked.
  if (existing.role === 'STUDENT') {
    if (!nextSectionId) {
      const curAssign = await db.get('SELECT section_id FROM user_section_assignments WHERE user_id = $1', [userId]);
      if (curAssign) nextSectionId = curAssign.section_id;
    }

    if (payload.rollNumber !== undefined || payload.studentRollNo !== undefined) {
      const rawRoll = String(payload.rollNumber ?? payload.studentRollNo ?? '').trim().toUpperCase();
      if (rawRoll && !/^[A-Z0-9-]{4,30}$/.test(rawRoll)) {
        const err = new Error('Student Registration / Roll No must be 4-30 alphanumeric characters or hyphens.');
        err.status = 400;
        throw err;
      }
      nextRollNo = rawRoll || null;
    }

    if (payload.departmentId !== undefined && payload.departmentId !== null && String(payload.departmentId).trim() !== '') {
      const candidateDept = String(payload.departmentId).trim().toUpperCase();
      const deptRow = await db.get('SELECT department_id FROM departments WHERE department_id = $1', [candidateDept]);
      if (!deptRow) {
        const err = new Error(`Unknown academic department: ${candidateDept}`);
        err.status = 400;
        throw err;
      }
      nextDepartmentId = deptRow.department_id;
    }

    const curParts = String(nextSectionId || `${nextDepartmentId || 'CSE'}-SEM_3-A`).split('-');
    let nextSem = curParts[1] || 'SEM_3';
    let nextSec = curParts.slice(2).join('-') || 'A';

    if (payload.sectionId && String(payload.sectionId).includes('-')) {
      const sp = String(payload.sectionId).trim().toUpperCase().split('-');
      if (sp.length >= 3) {
        if (payload.departmentId === undefined) {
          const deptCheck = await db.get('SELECT department_id FROM departments WHERE department_id = $1', [sp[0]]);
          if (deptCheck) nextDepartmentId = deptCheck.department_id;
        }
        nextSem = sp[1];
        nextSec = sp.slice(2).join('-');
      }
    }
    if (payload.semesterId !== undefined && payload.semesterId) {
      const candSem = String(payload.semesterId).trim().toUpperCase();
      if (!/^SEM_[1-8]$/.test(candSem)) {
        const err = new Error('Invalid semester selection. Must be SEM_1 through SEM_8.');
        err.status = 400;
        throw err;
      }
      nextSem = candSem;
    }
    if (payload.sectionName !== undefined && payload.sectionName) {
      const candSec = String(payload.sectionName).trim().toUpperCase();
      if (!['A', 'B', 'C', 'D'].includes(candSec)) {
        const err = new Error('Invalid section selection. Choose Section A, B, C, or D.');
        err.status = 400;
        throw err;
      }
      nextSec = candSec;
    }

    if (
      payload.departmentId !== undefined ||
      payload.semesterId !== undefined ||
      payload.sectionName !== undefined ||
      payload.sectionId !== undefined
    ) {
      const effectiveDept = nextDepartmentId || 'CSE';
      nextSectionId = `${effectiveDept}-${nextSem}-${nextSec}`;
      try {
        await db.run(
          `INSERT INTO sections (section_id, department_id, semester_id, section_name, student_count, academic_session)
           VALUES ($1, $2, $3, $4, 60, '2026-2027')
           ON CONFLICT (section_id) DO NOTHING`,
          [nextSectionId, effectiveDept, nextSem, nextSec]
        );
      } catch {
        // Ignore if section already exists under unique constraint
      }
      if (!isSharedDeptStudent) {
        await db.run(
          `INSERT INTO user_section_assignments (user_id, section_id)
           VALUES ($1, $2)
           ON CONFLICT (user_id) DO UPDATE SET section_id = EXCLUDED.section_id`,
          [userId, nextSectionId]
        );
      }
    }
  }

  if (!isSharedDeptStudent) {
    await db.run(
      `UPDATE users
       SET full_name = $1, mobile_number = $2, bio = $3, schedule_alerts = $4, lab_booking_alerts = $5,
           student_roll_no = $6, department_id = $7
       WHERE user_id = $8`,
      [nextFullName, nextMobile, nextBio, nextScheduleAlerts, nextLabBookingAlerts, nextRollNo, nextDepartmentId, userId]
    );
  }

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

  const scopeClaims = await buildScopeClaims({ ...existing, department_id: nextDepartmentId, student_roll_no: nextRollNo });
  if (existing.role === 'STUDENT' && nextSectionId) {
    scopeClaims.sectionId = nextSectionId;
  }
  const refreshedUser = {
    userId: existing.user_id,
    pnr: existing.pnrno,
    pnrno: existing.pnrno,
    rollNumber: existing.role === 'STUDENT' ? (nextRollNo || existing.pnrno) : existing.pnrno,
    email: existing.email,
    fullName: nextFullName,
    role: existing.role,
    departmentId: nextDepartmentId,
    status: existing.status,
    ...(isSharedDeptStudent
      ? {
          mobileNumber: nextMobile || '',
          bio: nextBio || '',
          scheduleAlerts: nextScheduleAlerts,
          labBookingAlerts: nextLabBookingAlerts
        }
      : {}),
    ...scopeClaims
  };
  const refreshedToken = jwt.sign(refreshedUser, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  const profile = await getUserProfile(userId, { ...tokenClaims, ...refreshedUser });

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
  rotateRefreshToken,
  revokeRefreshToken,
  getUserProfile,
  updateUserProfile
};
