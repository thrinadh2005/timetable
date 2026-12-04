process.env.NODE_ENV = 'test';
process.env.PG_ENGINE = 'pglite';
process.env.DATABASE_URL = 'pglite://memory';
process.env.JWT_SECRET = 'gmritdu-test-suite-high-entropy-secret-2026!';
process.env.ALLOWED_ORIGIN = 'http://localhost:3000';

const bcrypt = require('bcryptjs');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../server');
const { db, closePool } = require('../src/config/database');
const { initiateRecovery, verifyOtpCode } = require('../src/services/passwordRecoveryService');
const { closeRedis } = require('../src/services/redisClient');
const { closeAllStreams } = require('../src/services/notificationStream');
const { flushTelemetryLogs } = require('../src/middleware/telemetry');
const { archiveOldLogs } = require('../src/services/auditArchivalService');

let server;
let baseUrl;

const ADMIN_PASS = process.env.INITIAL_ADMIN_PASSWORD || 'Admin@GMRIT2026';
const FACULTY_PASS = process.env.INITIAL_FACULTY_PASSWORD || 'Faculty@GMRIT2026';
const STUDENT_PASS = process.env.INITIAL_STUDENT_PASSWORD || 'Student@GMRIT2026';

const tokens = {};

async function api(path, { method = 'GET', token, body, headers = {}, rawBody } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  let payload = rawBody;
  if (body !== undefined && rawBody === undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: payload
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function loginAs(identifier, password) {
  const res = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { identifier, password }
  });
  assert.equal(res.status, 200, `Expected login success for ${identifier}, got ${res.status}: ${res.text}`);
  assert.equal(res.json.success, true);
  assert.ok(res.json.data.token);
  return res.json.data;
}

describe('GMRITDU Timetable & Academic Operations — Comprehensive Suite', () => {
  let seededStaffCountBeforeTests = -1;
  let seededDocsCountBeforeTests = -1;
  let seededSlotsCountBeforeTests = -1;

  before(async () => {
    await app.bootstrap();

    const [stCnt, docCnt, slotCnt] = await Promise.all([
      db.get('SELECT COUNT(*)::int as c FROM staff'),
      db.get('SELECT COUNT(*)::int as c FROM timetable_documents'),
      db.get('SELECT COUNT(*)::int as c FROM timetable_slots')
    ]);
    seededStaffCountBeforeTests = stCnt?.c ?? -1;
    seededDocsCountBeforeTests = docCnt?.c ?? -1;
    seededSlotsCountBeforeTests = slotCnt?.c ?? -1;

    // Seed isolated in-memory test fixtures ONLY for API/workflow tests (real app boots with 0 faculty & 0 timetables)
    const adminHash = bcrypt.hashSync(ADMIN_PASS, 8);
    const facHash = bcrypt.hashSync(FACULTY_PASS, 8);
    await db.run(
      `INSERT INTO users (user_id, pnrno, email, password_hash, full_name, role, department_id, status)
       VALUES
         ('USR-COORD001', 'COORD001', 'cse.admin@gmrit.edu.in', $1, 'Dr. K. Lakshmana Rao (HOD CSE)', 'DEPT_ADMIN', 'CSE', 'ACTIVE'),
         ('USR-COORD002', 'COORD002', 'timetable.coord@gmrit.edu.in', $1, 'Timetable Coordinator (CSE)', 'COORDINATOR', 'CSE', 'ACTIVE'),
         ('USR-52171', '52171', 'sravani.m@gmritdu.edu.in', $2, 'M. Sravani (Faculty Instructor)', 'TEACHING_STAFF', 'CSE', 'ACTIVE'),
         ('USR-52172', '52172', 'faculty2.cse@gmritdu.edu.in', $2, 'Test Substitute Faculty (CSE)', 'TEACHING_STAFF', 'CSE', 'ACTIVE'),
         ('USR-50008', '50008', 'raghu.m@gmrit.edu.in', $2, 'M. Raghu (Technical Lab Staff)', 'NON_TEACHING_STAFF', 'CSE', 'ACTIVE')
       ON CONFLICT (pnrno) DO NOTHING`,
      [adminHash, facHash]
    );
    await db.run(
      `INSERT INTO staff (staff_id, user_id, department_id, full_name, category, designation, official_email, display_approved)
       VALUES
         ('52171', 'USR-52171', 'CSE', 'M. Sravani', 'TEACHING', 'Assistant Professor', 'sravani.m@gmritdu.edu.in', 1),
         ('52172', 'USR-52172', 'CSE', 'Test Substitute Faculty', 'TEACHING', 'Assistant Professor', 'faculty2.cse@gmritdu.edu.in', 1),
         ('50008', 'USR-50008', 'CSE', 'M. Raghu', 'NON_TEACHING', 'Technical Assistant', 'raghu.m@gmrit.edu.in', 1)
       ON CONFLICT (staff_id) DO NOTHING`
    );

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    tokens.superAdmin = (await loginAs('ADMIN001', ADMIN_PASS)).token;
    tokens.hodCse = (await loginAs('COORD001', ADMIN_PASS)).token;
    tokens.hodEce = (await loginAs('HOD-ECE', ADMIN_PASS)).token;
    tokens.coordCse = (await loginAs('COORD002', ADMIN_PASS)).token;
    tokens.deanSoac = (await loginAs('DEAN001', ADMIN_PASS)).token;
    tokens.deanSoae = (await loginAs('DEAN002', ADMIN_PASS)).token;
    tokens.facultyCse = (await loginAs('52171', FACULTY_PASS)).token;
    tokens.labStaffCse = (await loginAs('50008', FACULTY_PASS)).token;
    tokens.studentCse = (await loginAs('STUDENT-CSE', STUDENT_PASS)).token;
  });

  after(async () => {
    closeAllStreams();
    await flushTelemetryLogs();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeRedis();
    await closePool();
  });

  describe('1. Health, Security Headers & Telemetry', () => {
    it('returns UP on /api/v1/health and security headers on responses', async () => {
      const res = await api('/api/v1/health');
      assert.equal(res.status, 200);
      assert.equal(res.json.status, 'UP');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.ok(res.headers.get('content-security-policy'));
    });

    it('returns 400 INVALID_JSON for malformed JSON body instead of 500 stack trace', async () => {
      const res = await api('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        rawBody: '{"identifier": "ADMIN001", '
      });
      assert.equal(res.status, 400);
      assert.equal(res.json.error, 'INVALID_JSON');
    });

    it('filters sensitive telemetry audit logs for non-governor roles while allowing governors', async () => {
      const unauth = await api('/api/v1/telemetry');
      assert.equal(unauth.status, 401);

      const studentTel = await api('/api/v1/telemetry', { token: tokens.studentCse });
      assert.equal(studentTel.status, 200);
      assert.deepEqual(studentTel.json.data.auditLogs, []);
      assert.deepEqual(studentTel.json.data.securityEvents, []);

      const adminTel = await api('/api/v1/telemetry', { token: tokens.superAdmin });
      assert.equal(adminTel.status, 200);
      assert.ok(adminTel.json.data.systemSnapshot);
      assert.ok(adminTel.json.data.dbStats);
    });
  });

  describe('2. Authentication, Password Hardening, Lockout & Recovery', () => {
    it('blocks blind email-only SSO login, disabled demo-login, and non-student public registration', async () => {
      const ssoGoogle = await api('/api/v1/auth/sso/google', {
        method: 'POST',
        body: { email: 'admin@gmrit.edu.in' }
      });
      assert.ok([403, 503].includes(ssoGoogle.status));

      const ssoMs = await api('/api/v1/auth/sso/microsoft', {
        method: 'POST',
        body: { email: 'admin@gmrit.edu.in' }
      });
      assert.ok([403, 503].includes(ssoMs.status));

      const demo = await api('/api/v1/blockchain/demo-login', { method: 'POST', body: { pnr: 'ADMIN001' } });
      assert.equal(demo.status, 403);
      assert.equal(demo.json.error, 'DEMO_LOGIN_DISABLED');

      const privReg = await api('/api/v1/auth/register', {
        method: 'POST',
        body: {
          fullName: 'Privilege Escalation Attempt',
          email: 'attacker@gmrit.edu.in',
          pnrno: 'ATK999',
          role: 'SUPER_ADMIN',
          departmentId: 'CSE',
          password: 'Password@123',
          confirmPassword: 'Password@123'
        }
      });
      assert.equal(privReg.status, 400);
    });

    it('locks out an identifier after 5 consecutive failed logins', async () => {
      const fakeId = '24341A99ZZ';
      for (let i = 0; i < 5; i++) {
        const fail = await api('/api/v1/auth/login', {
          method: 'POST',
          body: { identifier: fakeId, password: 'WrongPassword1!' }
        });
        assert.equal(fail.status, 401);
      }
      const locked = await api('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: fakeId, password: 'WrongPassword1!' }
      });
      assert.equal(locked.status, 429);
      assert.equal(locked.json.error, 'ACCOUNT_TEMPORARILY_LOCKED');
    });

    it('preserves < and > characters inside passwords during registration & login and invalidates token on logout', async () => {
      const email = '24341a0598@gmrit.edu.in';
      const pnr = '24341A0598';
      const specialPass = 'Spec<2026>Pass!';

      const reg = await api('/api/v1/auth/register', {
        method: 'POST',
        body: {
          fullName: 'Test Special Student',
          email,
          pnrno: pnr,
          role: 'STUDENT',
          departmentId: 'CSE',
          password: specialPass,
          confirmPassword: specialPass
        }
      });
      assert.equal(reg.status, 201, `Registration failed: ${reg.text}`);

      const logged = await loginAs(pnr, specialPass);
      const meBefore = await api('/api/v1/auth/me', { token: logged.token });
      assert.equal(meBefore.status, 200);
      assert.equal(meBefore.json.data.pnr, pnr);

      const out = await api('/api/v1/auth/logout', { method: 'POST', token: logged.token });
      assert.equal(out.status, 200);

      const meAfter = await api('/api/v1/auth/me', { token: logged.token });
      assert.equal(meAfter.status, 401);
    });

    it('suppresses demoOtp in NODE_ENV=production while verifying CSPRNG OTP cleanly when sandbox flag is active', async () => {
      const prevEnv = process.env.NODE_ENV;
      const prevOtpFlag = process.env.SANDBOX_DISCLOSE_OTP;
      try {
        process.env.NODE_ENV = 'production';
        process.env.SANDBOX_DISCLOSE_OTP = 'true';
        const prodReset = await initiateRecovery(
          { variant: 'EMAIL_OTP', identifier: '24341A0598' },
          '127.0.0.1'
        );
        assert.equal(prodReset.demoOtp, undefined, 'demoOtp MUST NOT be exposed in production');
        assert.ok(prodReset.resetToken);
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.SANDBOX_DISCLOSE_OTP = prevOtpFlag;
      }

      process.env.SANDBOX_DISCLOSE_OTP = 'true';
      try {
        const devReset = await initiateRecovery(
          { variant: 'EMAIL_OTP', identifier: '24341A0598' },
          '127.0.0.1'
        );
        assert.ok(devReset.demoOtp && /^\d{6}$/.test(devReset.demoOtp));
        const verified = await verifyOtpCode(devReset.resetToken, devReset.demoOtp, '127.0.0.1');
        assert.equal(verified.success, true);
      } finally {
        process.env.SANDBOX_DISCLOSE_OTP = prevOtpFlag;
      }
    });
  });

  describe('3. RBAC & Multi-Tenant / Dean / HOD Scope Isolation', () => {
    it('prevents unauthenticated and authenticated role/pnr spoofing on role-dashboard & laboratories', async () => {
      const dashGuest = await api('/api/v1/availability/role-dashboard?role=SUPER_ADMIN');
      assert.equal(dashGuest.status, 200);
      assert.notEqual(dashGuest.json.data.role, 'SUPER_ADMIN');

      const dashSpoof = await api('/api/v1/availability/role-dashboard?role=SUPER_ADMIN', {
        token: tokens.studentCse
      });
      assert.equal(dashSpoof.status, 200);
      assert.equal(dashSpoof.json.data.role, 'STUDENT');

      const labsPublic = await api('/api/v1/laboratories?scope=MY_LABS&role=SUPER_ADMIN');
      assert.equal(labsPublic.status, 200);
      assert.equal(labsPublic.json.userScope, 'ALL');
    });

    it('allows DEAN (SOAC) school-wide edits inside SOAC while blocking SOAE & restricts HOD to own dept', async () => {
      const schoolsRes = await api('/api/v1/departments/schools');
      assert.equal(schoolsRes.status, 200);
      assert.ok(schoolsRes.json.data.length >= 4);

      const hodEditEce = await api('/api/v1/departments/ECE', {
        method: 'PUT',
        token: tokens.hodCse,
        body: { description: 'Unauthorized HOD edit' }
      });
      assert.equal(hodEditEce.status, 403);

      const deanEditIt = await api('/api/v1/departments/IT', {
        method: 'PUT',
        token: tokens.deanSoac,
        body: { hodName: 'Dr. K. Koteswara Rao' }
      });
      assert.equal(deanEditIt.status, 200, `Dean SOAC update IT failed: ${deanEditIt.text}`);

      const deanEditEce = await api('/api/v1/departments/ECE', {
        method: 'PUT',
        token: tokens.deanSoac,
        body: { hodName: 'Cross school attempt' }
      });
      assert.equal(deanEditEce.status, 403);

      const studentAdmin = await api('/api/v1/admin/users', { token: tokens.studentCse });
      assert.equal(studentAdmin.status, 403);
    });
  });

  describe('4. Timetable, Workload Matrix & Zero-Collision Slot CRUD', () => {
    it('serves academic hierarchy, section timetable, student personal section & faculty workload matrix', async () => {
      const hierarchy = await api('/api/v1/timetables/hierarchy');
      assert.equal(hierarchy.status, 200);
      assert.ok(hierarchy.json.data.departments.length >= 5);

      const mySec = await api('/api/v1/timetables/my-section', { token: tokens.studentCse });
      assert.equal(mySec.status, 200);
      assert.equal(mySec.json.enrolledCohort.sectionId, 'CSE-SEM_3-A');

      const workload = await api('/api/v1/timetables/faculty-workload?department=CSE');
      assert.equal(workload.status, 200);
      assert.ok(workload.json.data.length > 0);
      assert.equal(typeof workload.json.data[0].total_periods_per_week, 'number');
      assert.equal(workload.json.data[0].max_recommended_periods, 18);
    });

    it('creates, detects 409 collisions on, updates, and deletes timetable slots cleanly (with auto version resolution)', async () => {
      const room = await db.get("SELECT room_id FROM rooms WHERE department_id = 'CSE' AND room_type = 'CLASSROOM' LIMIT 1");
      const section = await db.get("SELECT section_id FROM sections WHERE department_id = 'CSE' LIMIT 1");
      const subject = await db.get("SELECT subject_id FROM subjects WHERE department_id = 'CSE' LIMIT 1");
      const faculty = await db.get("SELECT staff_id FROM staff WHERE department_id = 'CSE' AND category = 'TEACHING' LIMIT 1");

      let chosen = null;
      for (const day of ['SATURDAY', 'FRIDAY', 'THURSDAY']) {
        for (const p of [7, 6, 5]) {
          const conflict = await db.get(
            `SELECT slot_id FROM timetable_slots WHERE day_of_week = $1 AND period_index = $2 AND (room_id = $3 OR section_id = $4 OR faculty_id = $5)`,
            [day, p, room.room_id, section.section_id, faculty.staff_id]
          );
          if (!conflict) {
            chosen = { day, p };
            break;
          }
        }
        if (chosen) break;
      }
      assert.ok(chosen, 'Expected at least one open test slot in seeded timetable');

      const created = await api('/api/v1/admin/slots', {
        method: 'POST',
        token: tokens.hodCse,
        body: {
          section_id: section.section_id,
          day_of_week: chosen.day,
          period_index: chosen.p,
          subject_id: subject.subject_id,
          faculty_id: faculty.staff_id,
          room_id: room.room_id
        }
      });
      assert.equal(created.status, 201, `Slot creation failed: ${created.text}`);
      const slotId = created.json.data.slotId || created.json.data.slot_id;
      assert.ok(slotId);

      // Duplicate/overlapping booking must return 409 conflict
      const duplicate = await api('/api/v1/admin/slots', {
        method: 'POST',
        token: tokens.hodCse,
        body: {
          section_id: section.section_id,
          day_of_week: chosen.day,
          period_index: chosen.p,
          subject_id: subject.subject_id,
          faculty_id: faculty.staff_id,
          room_id: room.room_id
        }
      });
      assert.equal(duplicate.status, 409);

      const updated = await api(`/api/v1/admin/slots/${slotId}`, {
        method: 'PUT',
        token: tokens.hodCse,
        body: {
          section_id: section.section_id,
          day_of_week: chosen.day,
          period_index: chosen.p,
          subject_id: subject.subject_id,
          faculty_id: faculty.staff_id,
          room_id: room.room_id
        }
      });
      assert.equal(updated.status, 200);

      const del = await api(`/api/v1/admin/slots/${slotId}`, {
        method: 'DELETE',
        token: tokens.hodCse
      });
      assert.equal(del.status, 200);
    });
  });

  describe('5. Facility Availability, Seminar Hall Booking, Dual-Write & Lab Vacancy Filter', () => {
    it('books SEMINAR_HALL (5-G-08) cleanly without check constraint errors and rejects overlapping reservations', async () => {
      const seminarHall = await db.get("SELECT room_id, room_number, room_type FROM rooms WHERE room_id = '5-G-08' OR room_type = 'SEMINAR_HALL' LIMIT 1");
      assert.ok(seminarHall, 'Expected seeded SEMINAR_HALL room');

      const bookRes = await api('/api/v1/availability/plan-event', {
        method: 'POST',
        token: tokens.hodCse,
        body: {
          facilityId: seminarHall.room_id,
          title: 'Automated Test Technical Symposium',
          clubName: 'ACM Student Chapter',
          bookingDate: '2026-11-28',
          dayOfWeek: 'SATURDAY',
          periodIndex: 6,
          duration: 2,
          expectedAttendees: 95
        }
      });
      assert.equal(bookRes.status, 201, `Seminar Hall booking failed: ${bookRes.text}`);
      const bookingId = bookRes.json.data.bookingId || bookRes.json.data.booking_id;
      assert.ok(bookingId);

      const conflictRes = await api('/api/v1/availability/plan-event', {
        method: 'POST',
        token: tokens.facultyCse,
        body: {
          facilityId: seminarHall.room_id,
          title: 'Conflicting Seminar',
          bookingDate: '2026-11-28',
          dayOfWeek: 'SATURDAY',
          periodIndex: 7,
          duration: 1
        }
      });
      assert.equal(conflictRes.status, 409);

      const cancelRes = await api(`/api/v1/availability/bookings/${bookingId}`, {
        method: 'DELETE',
        token: tokens.hodCse
      });
      assert.equal(cancelRes.status, 200);
    });

    it('synchronizes Lab Bookings across facility_bookings & lab_bookings and reflects in Period Vacancy Filter', async () => {
      const overviewBefore = await api('/api/v1/availability?day=SATURDAY&period=5&type=LABORATORY');
      assert.equal(overviewBefore.status, 200);
      const freeLab = overviewBefore.json.data.facilities.find((f) => f.status === 'AVAILABLE' && f.lab_id);
      assert.ok(freeLab, 'Expected at least one available lab on SATURDAY P5');

      const studentBook = await api(`/api/v1/laboratories/${encodeURIComponent(freeLab.lab_id)}/bookings`, {
        method: 'POST',
        token: tokens.studentCse,
        body: {
          title: 'Mini Project Sprint Review',
          bookingDate: '2026-11-28',
          dayOfWeek: 'SATURDAY',
          periodIndex: 5,
          durationPeriods: 1,
          notes: 'Need Node.js workstations'
        }
      });
      assert.equal(studentBook.status, 201, `Student lab booking failed: ${studentBook.text}`);
      assert.equal(studentBook.json.data.status, 'PENDING');
      const labBookingId = studentBook.json.data.bookingId || studentBook.json.data.booking_id;

      const overviewReserved = await api('/api/v1/availability?day=SATURDAY&period=5&type=LABORATORY');
      const matched = overviewReserved.json.data.facilities.find((f) => f.lab_id === freeLab.lab_id);
      assert.notEqual(matched.status, 'AVAILABLE', 'Booked lab must no longer show AVAILABLE');

      // Cross-dept HOD & out-of-school Dean must be blocked (403); in-school Dean (SOAC) allowed
      if (freeLab.department_id === 'CSE') {
        const crossHodApprove = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(labBookingId)}/approval`, {
          method: 'PUT',
          token: tokens.hodEce,
          body: { action: 'APPROVE' }
        });
        assert.equal(crossHodApprove.status, 403);

        const crossDeanApprove = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(labBookingId)}/approval`, {
          method: 'PUT',
          token: tokens.deanSoae,
          body: { action: 'APPROVE' }
        });
        assert.equal(crossDeanApprove.status, 403);

        const crossHodCancel = await api(`/api/v1/availability/bookings/${encodeURIComponent(labBookingId)}`, {
          method: 'DELETE',
          token: tokens.hodEce
        });
        assert.equal(crossHodCancel.status, 403);
      }

      const approveRes = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(labBookingId)}/approval`, {
        method: 'PUT',
        token: freeLab.department_id === 'CSE' ? tokens.deanSoac : tokens.superAdmin,
        body: { action: 'APPROVE' }
      });
      assert.equal(approveRes.status, 200);

      const facBookings = await api(`/api/v1/availability/bookings?facilityId=${encodeURIComponent(freeLab.room_id)}`);
      assert.equal(facBookings.status, 200);
      assert.ok(facBookings.json.data.some((b) => b.booking_id === labBookingId && b.status === 'CONFIRMED'));

      const delRes = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(labBookingId)}`, {
        method: 'DELETE',
        token: freeLab.department_id === 'CSE' ? tokens.deanSoac : tokens.superAdmin
      });
      assert.equal(delRes.status, 200);

      const overviewAfter = await api('/api/v1/availability?day=SATURDAY&period=5&type=LABORATORY');
      const restored = overviewAfter.json.data.facilities.find((f) => f.lab_id === freeLab.lab_id);
      assert.equal(restored.status, 'AVAILABLE');
    });

    it('enforces HOD scope and valid status enums on Laboratory Incidents', async () => {
      const cseLab = await db.get("SELECT lab_id FROM laboratories WHERE department_id = 'CSE' LIMIT 1");
      assert.ok(cseLab);

      const incCreate = await api('/api/v1/laboratories/incidents', {
        method: 'POST',
        token: tokens.labStaffCse,
        body: {
          lab_id: cseLab.lab_id,
          severity: 'MEDIUM',
          equipment_affected: 'PC-14 Monitor',
          description: 'Display cable flickering'
        }
      });
      assert.equal(incCreate.status, 201);
      const incidentId = incCreate.json.data.incidentId;
      assert.ok(incidentId);

      const badStatus = await api(`/api/v1/laboratories/incidents/${incidentId}/status`, {
        method: 'PATCH',
        token: tokens.hodCse,
        body: { status: 'DELETED_INVALID' }
      });
      assert.equal(badStatus.status, 400);

      const goodStatus = await api(`/api/v1/laboratories/incidents/${incidentId}/status`, {
        method: 'PATCH',
        token: tokens.hodCse,
        body: { status: 'RESOLVED', resolution_notes: 'Replaced HDMI cable' }
      });
      assert.equal(goodStatus.status, 200, `Incident update failed: ${goodStatus.text}`);

      // Verify Dean incident scoping: SOAE Dean sees no CSE incidents; SOAC Dean sees CSE incident
      const soaeIncidents = await api('/api/v1/laboratories/incidents?department=CSE', { token: tokens.deanSoae });
      assert.equal(soaeIncidents.status, 200);
      assert.equal(soaeIncidents.json.data.length, 0);

      const soacIncidents = await api('/api/v1/laboratories/incidents?department=CSE', { token: tokens.deanSoac });
      assert.equal(soacIncidents.status, 200);
      assert.ok(soacIncidents.json.data.some((i) => i.incident_id === incidentId));

      // Cross-dept HOD & out-of-school Dean cannot delete CSE incident (403); own-dept technician/HOD can delete (200)
      const crossHodIncDel = await api(`/api/v1/laboratories/incidents/${incidentId}`, {
        method: 'DELETE',
        token: tokens.hodEce
      });
      assert.equal(crossHodIncDel.status, 403);

      const crossDeanIncDel = await api(`/api/v1/laboratories/incidents/${incidentId}`, {
        method: 'DELETE',
        token: tokens.deanSoae
      });
      assert.equal(crossDeanIncDel.status, 403);

      const ownIncDel = await api(`/api/v1/laboratories/incidents/${incidentId}`, {
        method: 'DELETE',
        token: tokens.labStaffCse
      });
      assert.equal(ownIncDel.status, 200, `Incident delete failed: ${ownIncDel.text}`);

      const incAfterDel = await api('/api/v1/laboratories/incidents?department=CSE', { token: tokens.hodCse });
      assert.equal(incAfterDel.status, 200);
      assert.ok(!incAfterDel.json.data.some((i) => i.incident_id === incidentId));
    });
  });

  describe('6. Timetable Ingestion Pipeline (Upload -> Review & Alter -> Publish)', () => {
    it('rejects unsupported file extensions and cross-department uploads, then ingests, edits, and commits CSV accurately', async () => {
      const badForm = new FormData();
      badForm.append('departmentId', 'CSE');
      badForm.append('file', new Blob(['binary'], { type: 'application/octet-stream' }), 'malware.exe');
      const badRes = await fetch(`${baseUrl}/api/v1/ingestion/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.hodCse}` },
        body: badForm
      });
      assert.equal(badRes.status, 400);

      const csvText = 'Section,Day,Period,Subject,Faculty,Room\nCSE-SEM_3-A,MONDAY,2,Data Structures,M. Sravani,5-F-01\n';
      const crossForm = new FormData();
      crossForm.append('departmentId', 'ECE');
      crossForm.append('file', new Blob([csvText], { type: 'text/csv' }), 'ece_test.csv');
      const crossRes = await fetch(`${baseUrl}/api/v1/ingestion/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.hodCse}` },
        body: crossForm
      });
      assert.equal(crossRes.status, 403);

      const goodForm = new FormData();
      goodForm.append('departmentId', 'CSE');
      goodForm.append('file', new Blob([csvText], { type: 'text/csv' }), 'cse_test_schedule.csv');
      const upRes = await fetch(`${baseUrl}/api/v1/ingestion/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.hodCse}` },
        body: goodForm
      });
      const upJson = await upRes.json();
      assert.equal(upRes.status, 201, `Upload failed: ${JSON.stringify(upJson)}`);
      assert.equal(upJson.data.totalSlotsParsed, 1);
      const docId = upJson.data.docId;

      const stagedRes = await api(`/api/v1/ingestion/staged/${docId}`, { token: tokens.hodCse });
      assert.equal(stagedRes.status, 200);
      assert.equal(stagedRes.json.data.slots.length, 1);

      const alteredSlot = { ...stagedRes.json.data.slots[0], period: 3, room: '5-F-02' };
      const putRes = await api(`/api/v1/ingestion/staged/${docId}/slots`, {
        method: 'PUT',
        token: tokens.hodCse,
        body: { slots: [alteredSlot] }
      });
      assert.equal(putRes.status, 200);

      const checkAltered = await api(`/api/v1/ingestion/staged/${docId}`, { token: tokens.hodCse });
      assert.equal(checkAltered.json.data.slots[0].period, 3);
      assert.equal(checkAltered.json.data.slots[0].room, '5-F-02');

      const commitRes = await api(`/api/v1/ingestion/commit/${docId}`, {
        method: 'POST',
        token: tokens.hodCse
      });
      assert.equal(commitRes.status, 200, `Commit failed: ${commitRes.text}`);

      // Stage another upload, verify cross-dept DELETE blocked (403), and delete cleanly in own department (200)
      const draftForm = new FormData();
      draftForm.append('departmentId', 'CSE');
      draftForm.append('file', new Blob([csvText], { type: 'text/csv' }), 'cse_discard_draft.csv');
      const draftUpRes = await fetch(`${baseUrl}/api/v1/timetables/ingest/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.coordCse}` },
        body: draftForm
      });
      const draftUpJson = await draftUpRes.json();
      assert.equal(draftUpRes.status, 201);
      const draftDocId = draftUpJson.data.docId;

      const crossDelDoc = await api(`/api/v1/timetables/ingest/staged/${encodeURIComponent(draftDocId)}`, {
        method: 'DELETE',
        token: tokens.hodEce
      });
      assert.equal(crossDelDoc.status, 403);

      const ownDelDoc = await api(`/api/v1/timetables/ingest/staged/${encodeURIComponent(draftDocId)}`, {
        method: 'DELETE',
        token: tokens.coordCse
      });
      assert.equal(ownDelDoc.status, 200, `Draft doc delete failed: ${ownDelDoc.text}`);

      const stagedAfterDel = await api('/api/v1/timetables/ingest/staged?department=CSE', { token: tokens.coordCse });
      assert.equal(stagedAfterDel.status, 200);
      assert.ok(!stagedAfterDel.json.data.some((d) => d.doc_id === draftDocId));
    });
  });

  describe('7. Faculty Substitution Workflow', () => {
    it('finds a live scheduled slot, verifies free recommendations, creates, approves, and cancels a substitution', async () => {
      // Ensure a published live slot exists cleanly via DB / slot endpoint
      let liveSlot = await db.get(`
        SELECT ts.slot_id, ts.faculty_id, ts.day_of_week, ts.period_index, ts.section_id
        FROM timetable_slots ts
        JOIN sections sec ON ts.section_id = sec.section_id
        JOIN timetable_versions tv ON ts.version_id = tv.version_id
        WHERE sec.department_id = 'CSE' AND tv.status = 'PUBLISHED'
        LIMIT 1
      `);

      let createdSeedSlotId = null;
      if (!liveSlot) {
        const room = await db.get("SELECT room_id FROM rooms WHERE department_id = 'CSE' AND room_type = 'CLASSROOM' LIMIT 1");
        const section = await db.get("SELECT section_id FROM sections WHERE department_id = 'CSE' LIMIT 1");
        const subject = await db.get("SELECT subject_id FROM subjects WHERE department_id = 'CSE' LIMIT 1");
        const faculty = await db.get("SELECT staff_id FROM staff WHERE department_id = 'CSE' AND category = 'TEACHING' LIMIT 1");
        const slotAdd = await api('/api/v1/admin/slots', {
          method: 'POST',
          token: tokens.hodCse,
          body: {
            section_id: section.section_id,
            day_of_week: 'WEDNESDAY',
            period_index: 2,
            subject_id: subject.subject_id,
            faculty_id: faculty.staff_id,
            room_id: room.room_id
          }
        });
        assert.equal(slotAdd.status, 201);
        createdSeedSlotId = slotAdd.json.data.slotId || slotAdd.json.data.slot_id;
        liveSlot = {
          slot_id: createdSeedSlotId,
          faculty_id: faculty.staff_id,
          day_of_week: 'WEDNESDAY',
          period_index: 2,
          section_id: section.section_id
        };
      }

      const findRes = await api(
        `/api/v1/substitutions/find-slot?facultyId=${encodeURIComponent(liveSlot.faculty_id)}&day=${liveSlot.day_of_week}&period=${liveSlot.period_index}`
      );
      assert.equal(findRes.status, 200);
      assert.equal(findRes.json.found, true);

      const recRes = await api(
        `/api/v1/availability/recommendations?day=${liveSlot.day_of_week}&period=${liveSlot.period_index}&department=CSE&excludeFacultyId=${encodeURIComponent(liveSlot.faculty_id)}`
      );
      assert.equal(recRes.status, 200);
      assert.ok(recRes.json.data.availableFaculty.length > 0, 'Expected at least one free substitute faculty');
      const freeFaculty = recRes.json.data.availableFaculty[0];

      const createSub = await api('/api/v1/substitutions', {
        method: 'POST',
        token: tokens.hodCse,
        body: {
          slotId: liveSlot.slot_id,
          substituteFacultyId: freeFaculty.staff_id,
          leaveDate: '2026-11-30',
          reason: 'Academic conference duty'
        }
      });
      assert.equal(createSub.status, 201, `Substitution creation failed: ${createSub.text}`);
      const subId = createSub.json.data.substitutionId || createSub.json.data.substitution_id;
      assert.ok(subId);

      // Cross-dept HOD & out-of-school Dean blocked (403); in-school Dean (SOAC) allowed
      const crossHodSubApprove = await api(`/api/v1/substitutions/${subId}/status`, {
        method: 'PATCH',
        token: tokens.hodEce,
        body: { status: 'APPROVED' }
      });
      assert.equal(crossHodSubApprove.status, 403);

      const crossDeanSubDel = await api(`/api/v1/substitutions/${subId}`, {
        method: 'DELETE',
        token: tokens.deanSoae
      });
      assert.equal(crossDeanSubDel.status, 403);

      const approveSub = await api(`/api/v1/substitutions/${subId}/status`, {
        method: 'PATCH',
        token: tokens.deanSoac,
        body: { status: 'APPROVED' }
      });
      assert.equal(approveSub.status, 200);

      const delSub = await api(`/api/v1/substitutions/${subId}`, {
        method: 'DELETE',
        token: tokens.deanSoac
      });
      assert.equal(delSub.status, 200);

      if (createdSeedSlotId) {
        await api(`/api/v1/admin/slots/${createdSeedSlotId}`, { method: 'DELETE', token: tokens.hodCse });
      }
    });
  });

  describe('8. Events, Feedback, Notifications (incl. SSE auth) & Blockchain Integrity', () => {
    it('manages academic calendar events and checks date status cleanly', async () => {
      const ev = await api('/api/v1/events', {
        method: 'POST',
        token: tokens.superAdmin,
        body: {
          title: 'Autonomous Hackathon 2026',
          eventType: 'WORKSHOP',
          eventDate: '2026-12-12',
          endDate: '2026-12-12',
          departmentId: 'CSE',
          description: 'Test calendar workshop'
        }
      });
      assert.equal(ev.status, 201, `Event create failed: ${ev.text}`);
      const eventId = ev.json.data.eventId || ev.json.data.event_id;
      assert.ok(eventId);

      const dateCheck = await api('/api/v1/events/check-date?date=2026-12-12&department=CSE');
      assert.equal(dateCheck.status, 200);
      assert.equal(dateCheck.json.data.status, 'WORKSHOP');

      // Cross-dept & out-of-school event mutations blocked (403); in-school Dean allowed
      const crossHodEventCreate = await api('/api/v1/events', {
        method: 'POST',
        token: tokens.hodEce,
        body: { title: 'Blocked Cross Dept', eventType: 'WORKSHOP', eventDate: '2026-12-15', departmentId: 'CSE' }
      });
      assert.equal(crossHodEventCreate.status, 403);

      const crossDeanEventCreate = await api('/api/v1/events', {
        method: 'POST',
        token: tokens.deanSoac,
        body: { title: 'Blocked Cross School', eventType: 'WORKSHOP', eventDate: '2026-12-15', departmentId: 'ECE' }
      });
      assert.equal(crossDeanEventCreate.status, 403);

      const crossHodEventPatch = await api(`/api/v1/events/${eventId}/status`, {
        method: 'PATCH',
        token: tokens.hodEce,
        body: { status: 'COMPLETED' }
      });
      assert.equal(crossHodEventPatch.status, 403);

      const crossDeanEventDel = await api(`/api/v1/events/${eventId}`, {
        method: 'DELETE',
        token: tokens.deanSoae
      });
      assert.equal(crossDeanEventDel.status, 403);

      const soacEventPatch = await api(`/api/v1/events/${eventId}/status`, {
        method: 'PATCH',
        token: tokens.deanSoac,
        body: { status: 'COMPLETED' }
      });
      assert.equal(soacEventPatch.status, 200);

      const delEv = await api(`/api/v1/events/${eventId}`, {
        method: 'DELETE',
        token: tokens.deanSoac
      });
      assert.equal(delEv.status, 200);
    });

    it('routes feedback by scope, blocks student access to institutional feedback, blocks cross-dept HOD status changes, checks SSE stream auth, and validates blockchain integrity', async () => {
      const stuBlockedFb = await api('/api/v1/feedback', {
        method: 'POST',
        token: tokens.studentCse,
        body: {
          category: 'LAB_FACILITY',
          rating: 4,
          title: 'Blocked Student Ticket',
          comments: 'Students must not access institutional feedback module',
          department_id: 'CSE'
        }
      });
      assert.equal(stuBlockedFb.status, 403);

      const fb = await api('/api/v1/feedback', {
        method: 'POST',
        token: tokens.facultyCse,
        body: {
          category: 'LAB_FACILITY',
          rating: 4,
          title: 'Projector Focus Check',
          comments: 'Room 5-F-01 projector needs alignment',
          department_id: 'CSE'
        }
      });
      assert.equal(fb.status, 201, `Feedback submit failed: ${fb.text}`);
      const fbId = fb.json.data.feedback_id || fb.json.data.feedbackId;

      // Cross-dept ticket cannot be updated by CSE HOD
      const eceFb = await api('/api/v1/feedback', {
        method: 'POST',
        token: tokens.superAdmin,
        body: {
          category: 'GENERAL',
          rating: 5,
          title: 'ECE Feedback Item',
          comments: 'Verify ECE dept isolation',
          department_id: 'ECE'
        }
      });
      assert.equal(eceFb.status, 201);
      const eceFbId = eceFb.json.data.feedback_id || eceFb.json.data.feedbackId;

      const crossPatch = await api(`/api/v1/feedback/${eceFbId}/status`, {
        method: 'PATCH',
        token: tokens.hodCse,
        body: { status: 'IMPLEMENTED' }
      });
      assert.equal(crossPatch.status, 403);

      const patchFb = await api(`/api/v1/feedback/${fbId}/status`, {
        method: 'PATCH',
        token: tokens.hodCse,
        body: { status: 'IMPLEMENTED', admin_notes: 'Technician dispatched' }
      });
      assert.equal(patchFb.status, 200);

      const notices = await api('/api/v1/notifications', { token: tokens.studentCse });
      assert.equal(notices.status, 200);
      assert.ok(Array.isArray(notices.json.data));

      // SSE endpoint rejects unauthenticated requests
      const sseUnauth = await api('/api/v1/notifications/stream');
      assert.equal(sseUnauth.status, 401);

      const chain = await api('/api/v1/blockchain/verify');
      assert.equal(chain.status, 200);
      assert.equal(chain.json.data.valid !== false && chain.json.data.isValid !== false, true);
    });
  });

  describe('9. Complete 7-Role Matrix — Every Role Login, Scope Claims & Feature Accessibility', () => {
    it('verifies login (PNR + Email) and scope claims across all 7 institutional roles, 4 Deans, and branch HODs/Coordinators', async () => {
      const checks = [
        { id: 'ADMIN001', pass: ADMIN_PASS, role: 'SUPER_ADMIN' },
        { id: 'admin@gmrit.edu.in', pass: ADMIN_PASS, role: 'SUPER_ADMIN' },
        { id: 'DEAN001', pass: ADMIN_PASS, role: 'DEAN', schoolId: 'SOAC' },
        { id: 'DEAN002', pass: ADMIN_PASS, role: 'DEAN', schoolId: 'SOAE' },
        { id: 'DEAN003', pass: ADMIN_PASS, role: 'DEAN', schoolId: 'SOPS' },
        { id: 'DEAN004', pass: ADMIN_PASS, role: 'DEAN', schoolId: 'SOCO' },
        { id: 'COORD001', pass: ADMIN_PASS, role: 'DEPT_ADMIN', dept: 'CSE' },
        { id: 'HOD-CSE', pass: ADMIN_PASS, role: 'DEPT_ADMIN', dept: 'CSE' },
        { id: 'HOD-ECE', pass: ADMIN_PASS, role: 'DEPT_ADMIN', dept: 'ECE' },
        { id: 'HOD-BSH', pass: ADMIN_PASS, role: 'DEPT_ADMIN', dept: 'BSH' },
        { id: 'COORD002', pass: ADMIN_PASS, role: 'COORDINATOR', dept: 'CSE' },
        { id: 'COORD-ECE', pass: ADMIN_PASS, role: 'COORDINATOR', dept: 'ECE' },
        { id: '52171', pass: FACULTY_PASS, role: 'TEACHING_STAFF', dept: 'CSE' },
        { id: '50008', pass: FACULTY_PASS, role: 'NON_TEACHING_STAFF', dept: 'CSE' },
        { id: 'STUDENT-CSE', pass: STUDENT_PASS, role: 'STUDENT', dept: 'CSE', sectionId: 'CSE-SEM_3-A' },
        { id: 'student.cse@gmrit.edu.in', pass: STUDENT_PASS, role: 'STUDENT', dept: 'CSE', sectionId: 'CSE-SEM_3-A' },
        { id: 'STUDENT-ECE', pass: STUDENT_PASS, role: 'STUDENT', dept: 'ECE', sectionId: 'ECE-SEM_3-A' },
        { id: 'STUDENT-BSH', pass: STUDENT_PASS, role: 'STUDENT', dept: 'BSH', sectionId: 'BSH-SEM_1-A' }
      ];

      for (const c of checks) {
        const session = await loginAs(c.id, c.pass);
        assert.equal(session.user.role, c.role, `Role mismatch for ${c.id}`);
        if (c.dept) assert.equal(session.user.departmentId, c.dept, `Department mismatch for ${c.id}`);
        if (c.schoolId) assert.equal(session.user.schoolId, c.schoolId, `School scope mismatch for ${c.id}`);
        if (c.sectionId) assert.equal(session.user.sectionId, c.sectionId, `Section scope mismatch for ${c.id}`);
      }
    });

    it('enforces exact positive & negative feature access across COORDINATOR, TEACHING_STAFF, NON_TEACHING_STAFF, DEAN & STUDENT', async () => {
      const coordEce = (await loginAs('COORD-ECE', ADMIN_PASS)).token;
      const deanSoae = (await loginAs('DEAN002', ADMIN_PASS)).token;

      // 1. COORDINATOR: can view dept users & labs, CANNOT approve lab bookings or triage feedback or touch other depts
      const coordUsers = await api('/api/v1/admin/users', { token: tokens.coordCse });
      assert.equal(coordUsers.status, 200);
      const coordApproveBlocked = await api('/api/v1/laboratories/bookings/NONEXISTENT/approval', {
        method: 'PUT',
        token: tokens.coordCse,
        body: { action: 'APPROVE' }
      });
      assert.equal(coordApproveBlocked.status, 403);
      const coordCrossSlotBlocked = await api('/api/v1/admin/slots', {
        method: 'POST',
        token: coordEce,
        body: { section_id: 'CSE-SEM_3-A', day_of_week: 'SATURDAY', period_index: 7, subject_id: 'X', faculty_id: '52171', room_id: '5-F-01' }
      });
      assert.equal(coordCrossSlotBlocked.status, 403);

      // 2. DEAN (SOAE): school-wide dashboard & pending requests work, CANNOT create new school (SUPER_ADMIN only)
      const deanDash = await api('/api/v1/availability/role-dashboard', { token: deanSoae });
      assert.equal(deanDash.status, 200);
      assert.equal(deanDash.json.data.role, 'DEAN');
      const deanCreateSchoolBlocked = await api('/api/v1/departments/schools', {
        method: 'POST',
        token: deanSoae,
        body: { schoolId: 'SOTEST', name: 'Unauthorized School' }
      });
      assert.equal(deanCreateSchoolBlocked.status, 403);

      // 3. TEACHING_STAFF: role-dashboard, substitutions list & lab-booking work; admin slots, ingestion & user directory blocked (403)
      const facDash = await api('/api/v1/availability/role-dashboard', { token: tokens.facultyCse });
      assert.equal(facDash.status, 200);
      assert.equal(facDash.json.data.role, 'TEACHING_STAFF');
      const facUsersBlocked = await api('/api/v1/admin/users', { token: tokens.facultyCse });
      assert.equal(facUsersBlocked.status, 403);
      const facSlotsBlocked = await api('/api/v1/admin/slots', {
        method: 'POST',
        token: tokens.facultyCse,
        body: { section_id: 'CSE-SEM_3-A', day_of_week: 'SATURDAY', period_index: 7, subject_id: 'X', faculty_id: '52171', room_id: '5-F-01' }
      });
      assert.equal(facSlotsBlocked.status, 403);

      // 4. NON_TEACHING_STAFF: role-dashboard & lab bookings/incidents work; substitutions, calendar create & cross-dept labs blocked (403)
      const labDash = await api('/api/v1/availability/role-dashboard', { token: tokens.labStaffCse });
      assert.equal(labDash.status, 200);
      assert.equal(labDash.json.data.role, 'NON_TEACHING_STAFF');
      const labAllBookings = await api('/api/v1/laboratories/all-bookings', { token: tokens.labStaffCse });
      assert.equal(labAllBookings.status, 200);
      const labSubBlocked = await api('/api/v1/substitutions', {
        method: 'POST',
        token: tokens.labStaffCse,
        body: { slotId: 'ANY', substituteFacultyId: '52171' }
      });
      assert.equal(labSubBlocked.status, 403);
      const labEventBlocked = await api('/api/v1/events', {
        method: 'POST',
        token: tokens.labStaffCse,
        body: { title: 'Blocked', eventType: 'WORKSHOP', eventDate: '2026-12-20' }
      });
      assert.equal(labEventBlocked.status, 403);

      // 5. STUDENT: own bookings/my-requests & faculty-navigator allowed; institutional events/feedback, substitutions, admin users & incident creation blocked (403)
      const stuBookings = await api('/api/v1/laboratories/my-requests', { token: tokens.studentCse });
      assert.equal(stuBookings.status, 200);
      const stuNav = await api('/api/v1/timetables/faculty-navigator?day=MONDAY&period=1&department=CSE', { token: tokens.studentCse });
      assert.equal(stuNav.status, 200);
      const stuEventsBlocked = await api('/api/v1/events', { token: tokens.studentCse });
      assert.equal(stuEventsBlocked.status, 403);
      const stuFeedbackBlocked = await api('/api/v1/feedback', { token: tokens.studentCse });
      assert.equal(stuFeedbackBlocked.status, 403);
      const stuIncidentBlocked = await api('/api/v1/laboratories/incidents', {
        method: 'POST',
        token: tokens.studentCse,
        body: { lab_id: 'ANY', description: 'Blocked student report' }
      });
      assert.equal(stuIncidentBlocked.status, 403);
      const stuSubBlocked = await api('/api/v1/substitutions', {
        method: 'POST',
        token: tokens.studentCse,
        body: { slotId: 'ANY', substituteFacultyId: '52171' }
      });
      assert.equal(stuSubBlocked.status, 403);
      const stuFeedbackPatchBlocked = await api('/api/v1/feedback/ANY/status', {
        method: 'PATCH',
        token: tokens.studentCse,
        body: { status: 'IMPLEMENTED' }
      });
      assert.equal(stuFeedbackPatchBlocked.status, 403);
    });

    it('enforces complete Dean/HOD scope isolation across Subjects, Facilities, Laboratories, Staff & Audit Logs', async () => {
      // 1. Dean subject CRUD (fixes object vs schoolId bug): allowed in own school, 403 out of school
      const subBlocked = await api('/api/v1/timetables/subjects', {
        method: 'POST',
        token: tokens.deanSoac,
        body: { department_id: 'ECE', semester_id: 'SEM_3', subject_code: 'EC999', subject_name: 'Blocked Out Of School' }
      });
      assert.equal(subBlocked.status, 403);

      const subOk = await api('/api/v1/timetables/subjects', {
        method: 'POST',
        token: tokens.deanSoac,
        body: { department_id: 'CSE', semester_id: 'SEM_3', subject_code: 'CS998', subject_name: 'Dean SOAC Test Subject' }
      });
      assert.equal(subOk.status, 201, `Dean subject create failed: ${subOk.text}`);
      const createdSubId = subOk.json.data.subject_id;
      const subDelBlocked = await api(`/api/v1/timetables/subjects/${encodeURIComponent(createdSubId)}`, {
        method: 'DELETE',
        token: tokens.hodEce
      });
      assert.equal(subDelBlocked.status, 403);
      const subDelOk = await api(`/api/v1/timetables/subjects/${encodeURIComponent(createdSubId)}`, {
        method: 'DELETE',
        token: tokens.deanSoac
      });
      assert.equal(subDelOk.status, 200);

      // 2. Facility & Lab CRUD: HOD & Dean scoped strictly
      const facBlocked = await api('/api/v1/availability/facilities', {
        method: 'POST',
        token: tokens.hodCse,
        body: { department_id: 'ECE', room_number: 'BLOCK-ECE-99', capacity: 60 }
      });
      assert.equal(facBlocked.status, 403);

      const facOk = await api('/api/v1/availability/facilities', {
        method: 'POST',
        token: tokens.deanSoac,
        body: { department_id: 'CSE', room_number: 'SOAC-TMP-99', capacity: 60 }
      });
      assert.equal(facOk.status, 201, `Dean facility create failed: ${facOk.text}`);
      const roomId = facOk.json.data.room_id;

      const facCrossEdit = await api(`/api/v1/availability/facilities/${encodeURIComponent(roomId)}`, {
        method: 'PUT',
        token: tokens.hodEce,
        body: { capacity: 120 }
      });
      assert.equal(facCrossEdit.status, 403);

      const facDel = await api(`/api/v1/availability/facilities/${encodeURIComponent(roomId)}`, {
        method: 'DELETE',
        token: tokens.hodCse
      });
      assert.equal(facDel.status, 200);

      // 3. Staff & User cross-dept boundary checks
      const staffOverwriteBlocked = await api('/api/v1/staff', {
        method: 'POST',
        token: tokens.hodEce,
        body: { staff_id: '52171', full_name: 'Cross Dept Steal Attempt', department_id: 'ECE' }
      });
      assert.equal(staffOverwriteBlocked.status, 403);

      const userCrossDeptBlocked = await api('/api/v1/admin/users', {
        method: 'POST',
        token: tokens.hodEce,
        body: {
          full_name: 'Blocked Cross Dept User',
          email: 'blocked_cross@gmrit.edu.in',
          pnrno: '99999BLOCK',
          role: 'STUDENT',
          department_id: 'CSE',
          password: 'Password@123'
        }
      });
      assert.equal(userCrossDeptBlocked.status, 403);

      // 4. Substitution cross-school Dean block
      const cseSlot = await db.get("SELECT ts.slot_id, ts.faculty_id FROM timetable_slots ts JOIN sections s ON ts.section_id = s.section_id WHERE s.department_id = 'CSE' LIMIT 1");
      if (cseSlot) {
        const subCrossDean = await api('/api/v1/substitutions', {
          method: 'POST',
          token: tokens.deanSoae,
          body: { slotId: cseSlot.slot_id, substituteFacultyId: '50008', leaveDate: '2026-12-10', reason: 'Cross school blocked' }
        });
        assert.equal(subCrossDean.status, 403);
      }

      // 5. Audit logs allowed cleanly for Dean & HOD (scoped)
      const deanLogs = await api('/api/v1/admin/audit-logs?limit=10', { token: tokens.deanSoac });
      assert.equal(deanLogs.status, 200);
      const hodLogs = await api('/api/v1/admin/audit-logs?limit=10', { token: tokens.hodCse });
      assert.equal(hodLogs.status, 200);

      // 6. Owner feedback withdrawal while PENDING (200), blocked once actioned (403)
      const pendingFb = await api('/api/v1/feedback', {
        method: 'POST',
        token: tokens.facultyCse,
        body: { category: 'GENERAL', rating: 5, title: 'Temp Faculty Ticket', comments: 'Testing withdraw' }
      });
      assert.equal(pendingFb.status, 201);
      const withdrawOk = await api(`/api/v1/feedback/${encodeURIComponent(pendingFb.json.data.feedbackId)}`, {
        method: 'DELETE',
        token: tokens.facultyCse
      });
      assert.equal(withdrawOk.status, 200);

      const actionedFb = await api('/api/v1/feedback', {
        method: 'POST',
        token: tokens.facultyCse,
        body: { category: 'TIMETABLE', rating: 4, title: 'Reviewed Faculty Ticket', comments: 'Cannot withdraw after review' }
      });
      assert.equal(actionedFb.status, 201);
      const actId = actionedFb.json.data.feedbackId;
      const markReviewed = await api(`/api/v1/feedback/${encodeURIComponent(actId)}/status`, {
        method: 'PATCH',
        token: tokens.hodCse,
        body: { status: 'REVIEWED' }
      });
      assert.equal(markReviewed.status, 200);
      const withdrawBlocked = await api(`/api/v1/feedback/${encodeURIComponent(actId)}`, {
        method: 'DELETE',
        token: tokens.facultyCse
      });
      assert.equal(withdrawBlocked.status, 403);
      const cleanUpFb = await api(`/api/v1/feedback/${encodeURIComponent(actId)}`, {
        method: 'DELETE',
        token: tokens.hodCse
      });
      assert.equal(cleanUpFb.status, 200);

      // 7. Scoped query endpoints prevent cross-department/cross-school leaks
      const deptOnlyRes = await api('/api/v1/departments?department=CSE', { token: tokens.hodCse });
      assert.equal(deptOnlyRes.status, 200);
      assert.equal(deptOnlyRes.json.data.length, 1);
      assert.equal(deptOnlyRes.json.data[0].department_id, 'CSE');

      const hierarchyCse = await api('/api/v1/timetables/hierarchy?department=CSE', { token: tokens.coordCse });
      assert.equal(hierarchyCse.status, 200);
      assert.equal(hierarchyCse.json.data.departments.length, 1);
      assert.equal(hierarchyCse.json.data.departments[0].department_id, 'CSE');
      assert.ok(hierarchyCse.json.data.subjects.every((s) => s.department_id === 'CSE'));

      const liveSoac = await api('/api/v1/availability/live-classes?day=MONDAY&period=1&school=SOAC', { token: tokens.deanSoac });
      assert.equal(liveSoac.status, 200);
      assert.ok((liveSoac.json.data.classes || []).every((c) => ['CSE', 'IT', 'AIML', 'AIDS', 'CYBER'].includes(c.department_id)));

      const recCse = await api('/api/v1/availability/recommendations?day=MONDAY&period=1&department=CSE', { token: tokens.coordCse });
      assert.equal(recCse.status, 200);
      assert.ok(recCse.json.data.vacantClassrooms.every((r) => r.department_id === 'CSE'));
      assert.ok(recCse.json.data.vacantLaboratories.every((l) => l.department_id === 'CSE'));
    });

    it('enforces student RBAC removals, IDOR guards, date-aware lab booking conflicts, maintenance states, and period-wise Faculty Navigator', async () => {
      // 1. Student blocked on institutional calendar & feedback endpoints, allowed on /events/check-date & /laboratories/my-requests
      const stuEvents = await api('/api/v1/events', { token: tokens.studentCse });
      assert.equal(stuEvents.status, 403);
      const stuCheckDate = await api('/api/v1/events/check-date?date=2026-12-21', { token: tokens.studentCse });
      assert.equal(stuCheckDate.status, 200);
      const stuFbGet = await api('/api/v1/feedback', { token: tokens.studentCse });
      assert.equal(stuFbGet.status, 403);

      // Staff still have access to both
      const facEvents = await api('/api/v1/events', { token: tokens.facultyCse });
      assert.equal(facEvents.status, 200);
      const facFb = await api('/api/v1/feedback', { token: tokens.facultyCse });
      assert.equal(facFb.status, 200);

      // 2. Date-aware laboratory booking availability, duplicate prevention, IDOR protection & maintenance blocking
      const labsRes = await api('/api/v1/laboratories?scope=ALL&department=CSE', { token: tokens.studentCse });
      assert.equal(labsRes.status, 200);
      const labRow = (labsRes.json.data || []).find((l) => l.lab_id);
      assert.ok(labRow, `Expected at least one CSE laboratory; got ${labsRes.text}`);
      const labId = labRow.lab_id;
      assert.ok(labRow.operating_hours && labRow.booking_rules);

      // Faculty books dateA (2026-12-21 Monday P6) -> becomes PENDING
      const dateA = '2026-12-21';
      const dateB = '2026-12-28';
      const facBook = await api(`/api/v1/laboratories/${encodeURIComponent(labId)}/bookings`, {
        method: 'POST',
        token: tokens.facultyCse,
        body: {
          title: 'Faculty Practical Workshop',
          booking_type: 'WORKSHOP',
          day_of_week: 'MONDAY',
          period_index: 6,
          duration_periods: 1,
          booking_date: dateA
        }
      });
      assert.equal(facBook.status, 201, `Faculty booking failed: ${facBook.text}`);
      const facBookingId = facBook.json.data.booking_id || facBook.json.data.bookingId;

      // IDOR: student cannot inspect faculty's individual booking ID, owner & HOD can
      const idorBlocked = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(facBookingId)}`, {
        token: tokens.studentCse
      });
      assert.equal(idorBlocked.status, 403);
      const ownerRead = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(facBookingId)}`, {
        token: tokens.facultyCse
      });
      assert.equal(ownerRead.status, 200);
      const hodRead = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(facBookingId)}`, {
        token: tokens.hodCse
      });
      assert.equal(hodRead.status, 200);

      // Student's my-requests must not leak faculty's booking
      const stuMyReqBefore = await api('/api/v1/laboratories/my-requests', { token: tokens.studentCse });
      assert.equal(stuMyReqBefore.status, 200);
      assert.equal(
        (stuMyReqBefore.json.data || []).some((b) => b.booking_id === facBookingId),
        false
      );

      // Date-specific availability: dateA P6 shows PENDING_APPROVAL, dateB P6 stays AVAILABLE
      const availDateA = await api(`/api/v1/availability?type=LABORATORY&date=${dateA}&day=MONDAY&period=6&department=CSE`, {
        token: tokens.studentCse
      });
      assert.equal(availDateA.status, 200);
      const matchA = availDateA.json.data.facilities.find((f) => f.lab_id === labId);
      assert.equal(matchA?.status, 'PENDING_APPROVAL');

      const availDateB = await api(`/api/v1/availability?type=LABORATORY&date=${dateB}&day=MONDAY&period=6&department=CSE`, {
        token: tokens.studentCse
      });
      assert.equal(availDateB.status, 200);
      const matchB = availDateB.json.data.facilities.find((f) => f.lab_id === labId);
      assert.equal(matchB?.status, 'AVAILABLE');

      // Duplicate own pending request guard
      const dupOwn = await api(`/api/v1/laboratories/${encodeURIComponent(labId)}/bookings`, {
        method: 'POST',
        token: tokens.facultyCse,
        body: {
          title: 'Duplicate Request Check',
          booking_type: 'WORKSHOP',
          day_of_week: 'MONDAY',
          period_index: 6,
          duration_periods: 1,
          booking_date: dateA
        }
      });
      assert.equal(dupOwn.status, 409);

      // HOD approves faculty booking on dateA -> slot flips to UNAVAILABLE on dateA & blocks student booking on dateA (409), while dateB still succeeds (201)!
      const approveFac = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(facBookingId)}/approval`, {
        method: 'PUT',
        token: tokens.hodCse,
        body: { action: 'APPROVE' }
      });
      assert.equal(approveFac.status, 200);

      const stuConflictA = await api(`/api/v1/laboratories/${encodeURIComponent(labId)}/bookings`, {
        method: 'POST',
        token: tokens.studentCse,
        body: {
          title: 'Conflicting Student Booking',
          booking_type: 'WORKSHOP',
          day_of_week: 'MONDAY',
          period_index: 6,
          duration_periods: 1,
          booking_date: dateA
        }
      });
      assert.equal(stuConflictA.status, 409);

      const stuBookB = await api(`/api/v1/laboratories/${encodeURIComponent(labId)}/bookings`, {
        method: 'POST',
        token: tokens.studentCse,
        body: {
          title: 'Next Week Lab Project Session',
          booking_type: 'WORKSHOP',
          day_of_week: 'MONDAY',
          period_index: 6,
          duration_periods: 1,
          booking_date: dateB
        }
      });
      assert.equal(stuBookB.status, 201);
      const stuBookingId = stuBookB.json.data.booking_id || stuBookB.json.data.bookingId;

      // Student's my-requests sees ONLY stuBookingId and redacts cross-student privacy in availability
      const stuMyReqAfter = await api('/api/v1/laboratories/my-requests', { token: tokens.studentCse });
      assert.equal((stuMyReqAfter.json.data || []).some((b) => b.booking_id === stuBookingId), true);
      assert.equal((stuMyReqAfter.json.data || []).some((b) => b.booking_id === facBookingId), false);

      // Critical incident puts lab UNDER_MAINTENANCE & blocks new booking
      const incRes = await api('/api/v1/laboratories/incidents', {
        method: 'POST',
        token: tokens.labStaffCse,
        body: {
          lab_id: labId,
          equipment_affected: 'UPS Main Breaker',
          severity: 'CRITICAL',
          description: 'Power trip check during QA'
        }
      });
      assert.equal(incRes.status, 201);
      const incId = incRes.json.data.incident_id;

      const maintAvail = await api(`/api/v1/availability?type=LABORATORY&date=${dateB}&day=MONDAY&period=7&department=CSE`, {
        token: tokens.studentCse
      });
      assert.equal(maintAvail.json.data.facilities.find((f) => f.lab_id === labId)?.status, 'UNDER_MAINTENANCE');

      const maintBookBlocked = await api(`/api/v1/laboratories/${encodeURIComponent(labId)}/bookings`, {
        method: 'POST',
        token: tokens.studentCse,
        body: {
          title: 'Blocked During Maintenance',
          booking_type: 'WORKSHOP',
          day_of_week: 'MONDAY',
          period_index: 7,
          duration_periods: 1,
          booking_date: dateB
        }
      });
      assert.equal(maintBookBlocked.status, 409);

      // Cleanup test incident & test bookings cleanly
      await api(`/api/v1/laboratories/incidents/${encodeURIComponent(incId)}`, { method: 'DELETE', token: tokens.hodCse });
      await api(`/api/v1/laboratories/bookings/${encodeURIComponent(stuBookingId)}`, { method: 'DELETE', token: tokens.studentCse });
      await api(`/api/v1/laboratories/bookings/${encodeURIComponent(facBookingId)}`, { method: 'DELETE', token: tokens.hodCse });

      // 3. Period-Wise Faculty Navigator returns real period assignments & redacts private staff IDs for students
      const navStudent = await api('/api/v1/timetables/faculty-navigator?day=MONDAY&period=1&department=CSE', {
        token: tokens.studentCse
      });
      assert.equal(navStudent.status, 200);
      assert.equal(navStudent.json.data.periodIndex, 1);
      assert.ok(Array.isArray(navStudent.json.data.scheduleEntries));
      assert.ok(Array.isArray(navStudent.json.data.availableFaculty));
      assert.ok(navStudent.json.data.scheduleEntries.every((f) => f.faculty_id === null));
      assert.ok(navStudent.json.data.availableFaculty.every((f) => f.staff_id === null));

      const navHod = await api('/api/v1/timetables/faculty-navigator?day=MONDAY&period=1&department=CSE', {
        token: tokens.hodCse
      });
      assert.equal(navHod.status, 200);
      if (navHod.json.data.availableFaculty.length > 0) {
        assert.ok(navHod.json.data.availableFaculty[0].staff_id, 'HOD should see staff_id');
      }
    });

    it('reads & updates authenticated personal profile, verifies zero legacy student rows seeded, & keeps faculty endpoints scoped cleanly', async () => {
      // Unauthenticated profile access is rejected
      const unauthProf = await api('/api/v1/auth/profile');
      assert.equal(unauthProf.status, 401);

      // Database seed contains ONLY the 10 common department student logins (STUDENT-CSE .. STUDENT-BSH), zero legacy CSV students
      const seededStudents = await db.all(
        "SELECT pnrno FROM users WHERE role = 'STUDENT' AND pnrno <> '24341A0598' ORDER BY pnrno"
      );
      assert.equal(seededStudents.length, 10, `Expected exactly 10 common student logins, got ${seededStudents.length}`);
      assert.equal(seededStudents.every((u) => /^STUDENT-[A-Z0-9]+$/.test(u.pnrno)), true);

      // Common Student profile returns enriched academic & cohort metadata
      const stuProfBefore = await api('/api/v1/auth/profile', { token: tokens.studentCse });
      assert.equal(stuProfBefore.status, 200);
      assert.equal(stuProfBefore.json.data.role, 'STUDENT');
      assert.equal(stuProfBefore.json.data.pnr, 'STUDENT-CSE');
      assert.equal(stuProfBefore.json.data.isSharedPortalAccount, true);
      assert.ok(stuProfBefore.json.data.departmentName);
      assert.ok(stuProfBefore.json.data.sectionId);

      // Registered individual student can persist personal profile & cohort updates while keeping role/pnr immutable
      const regStuLogin = await loginAs('24341A0598', 'Spec<2026>Pass!');
      const stuProfEdit = await api('/api/v1/auth/profile', {
        method: 'PATCH',
        token: regStuLogin.token,
        body: {
          fullName: 'Updated Student Profile Name',
          mobileNumber: '+91 9876543211',
          bio: 'AI Systems & Cloud Computing Track',
          rollNumber: '24341A0599',
          departmentId: 'ECE',
          semesterId: 'SEM_5',
          sectionName: 'B',
          scheduleAlerts: false,
          labBookingAlerts: true,
          role: 'SUPER_ADMIN',
          pnrno: 'ADMIN001'
        }
      });
      assert.equal(stuProfEdit.status, 200, `Profile update failed: ${stuProfEdit.text}`);
      assert.equal(stuProfEdit.json.data.fullName, 'Updated Student Profile Name');
      assert.equal(stuProfEdit.json.data.mobileNumber, '+91 9876543211');
      assert.equal(stuProfEdit.json.data.bio, 'AI Systems & Cloud Computing Track');
      assert.equal(stuProfEdit.json.data.rollNumber, '24341A0599');
      assert.equal(stuProfEdit.json.data.departmentId, 'ECE');
      assert.equal(stuProfEdit.json.data.sectionId, 'ECE-SEM_5-B');
      assert.equal(stuProfEdit.json.data.preferences.scheduleAlerts, false);
      assert.equal(stuProfEdit.json.data.preferences.labBookingAlerts, true);
      // Immutable governance claims must never change
      assert.equal(stuProfEdit.json.data.role, 'STUDENT');
      assert.equal(stuProfEdit.json.data.pnr, '24341A0598');
      assert.ok(stuProfEdit.json.token, 'Expected refreshed JWT token on profile update');

      // Refreshed JWT reflects updated fullName & cohort cleanly on /me
      const meUpdated = await api('/api/v1/auth/me', { token: stuProfEdit.json.token });
      assert.equal(meUpdated.status, 200);
      assert.equal(meUpdated.json.data.fullName, 'Updated Student Profile Name');
      assert.equal(meUpdated.json.data.role, 'STUDENT');
      assert.equal(meUpdated.json.data.departmentId, 'ECE');
      assert.equal(meUpdated.json.data.sectionId, 'ECE-SEM_5-B');

      // Unified Department Student Login (STUDENT-CSE) supports personal enrollment editing isolated per session JWT
      const deptStuLogin = await loginAs('STUDENT-CSE', STUDENT_PASS);
      const deptStuEdit = await api('/api/v1/auth/profile', {
        method: 'PATCH',
        token: deptStuLogin.token,
        body: {
          fullName: 'CSE Student Cohort Session',
          rollNumber: '23341A0599',
          departmentId: 'CSE',
          semesterId: 'SEM_5',
          sectionName: 'B'
        }
      });
      assert.equal(deptStuEdit.status, 200, `Unified STUDENT-CSE update failed: ${deptStuEdit.text}`);
      assert.equal(deptStuEdit.json.data.pnr, 'STUDENT-CSE');
      assert.equal(deptStuEdit.json.data.rollNumber, '23341A0599');
      assert.equal(deptStuEdit.json.data.sectionId, 'CSE-SEM_5-B');
      assert.ok(deptStuEdit.json.token, 'Expected refreshed JWT for STUDENT-CSE');

      const mySecRes = await api('/api/v1/timetables/my-section', { token: deptStuEdit.json.token });
      assert.equal(mySecRes.status, 200);
      assert.equal(mySecRes.json.enrolledCohort.sectionId, 'CSE-SEM_5-B');
      assert.equal(mySecRes.json.data.section.section_id, 'CSE-SEM_5-B');
      assert.equal(mySecRes.json.data.section.department_id, 'CSE');

      // Concurrent classmate login into STUDENT-CSE keeps the clean shared defaults (isolated per session JWT)
      const secondClassmateLogin = await loginAs('STUDENT-CSE', STUDENT_PASS);
      assert.equal(secondClassmateLogin.user.fullName, 'CSE Student Portal');
      assert.equal(secondClassmateLogin.user.sectionId, 'CSE-SEM_3-A');

      // Shared STUDENT-* login prevents students from changing the shared password and locking out classmates
      const sharedPwLock = await api('/api/v1/auth/change-password', {
        method: 'POST',
        token: deptStuLogin.token,
        body: {
          currentPassword: STUDENT_PASS,
          newPassword: 'TempLockPassword@99',
          confirmPassword: 'TempLockPassword@99'
        }
      });
      assert.equal(sharedPwLock.status, 403);
      assert.equal(sharedPwLock.json.error, 'SHARED_PORTAL_PASSWORD_LOCKED');

      // Validation rejects invalid short name
      const invalidEdit = await api('/api/v1/auth/profile', {
        method: 'PUT',
        token: tokens.studentCse,
        body: { fullName: 'X' }
      });
      assert.equal(invalidEdit.status, 400);

      // Faculty profile read keeps departmentId strictly immutable and personal lab requests endpoint responds 200
      const facProf = await api('/api/v1/auth/profile', { token: tokens.facultyCse });
      assert.equal(facProf.status, 200);
      assert.equal(facProf.json.data.role, 'TEACHING_STAFF');
      assert.ok(facProf.json.data.designation);

      const facDeptEsc = await api('/api/v1/auth/profile', {
        method: 'PATCH',
        token: tokens.facultyCse,
        body: { departmentId: 'ECE' }
      });
      assert.equal(facDeptEsc.status, 200);
      assert.equal(facDeptEsc.json.data.departmentId, 'CSE');

      const facMyReqs = await api('/api/v1/laboratories/my-requests', { token: tokens.facultyCse });
      assert.equal(facMyReqs.status, 200);
    });

    it('synchronizes Coordinator & HOD timetable add/alter/delete across Student Section, Faculty, Workload & Particular Lab timetables', async () => {
      // Find a free period on SATURDAY for Section CSE-SEM_7-D (clean 4th-year cohort), faculty 52171, and a CSE custody lab
      const myLabsRes = await api('/api/v1/laboratories?scope=MY_LABS', { token: tokens.labStaffCse });
      assert.equal(myLabsRes.status, 200);
      const labsAllRes = await api('/api/v1/laboratories?scope=ALL&department=CSE', { token: tokens.labStaffCse });
      assert.equal(labsAllRes.status, 200);
      const targetLab = (myLabsRes.json.data && myLabsRes.json.data[0]) || (labsAllRes.json.data && labsAllRes.json.data[0]);
      assert.ok(targetLab, 'Expected at least one CSE laboratory');

      const subjRes = await api('/api/v1/timetables/subjects?department=CSE', { token: tokens.coordCse });
      const targetSubj = (subjRes.json.data || [])[0];
      assert.ok(targetSubj, 'Expected CSE subject');

      const facSlotsBefore = await api('/api/v1/staff/faculty/52171/timetable', { token: tokens.facultyCse });
      assert.equal(facSlotsBefore.status, 200);
      const labSchedBefore = await api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/schedule`, {
        token: tokens.labStaffCse
      });
      assert.equal(labSchedBefore.status, 200);
      assert.ok(Array.isArray(labSchedBefore.json.data.slots));
      assert.ok(Array.isArray(labSchedBefore.json.data.bookings));

      // Pick a period (1..7) on SATURDAY that is completely free in targetLab & faculty 52171
      const busyPeriods = new Set([
        ...(facSlotsBefore.json.data.slots || []).filter((s) => s.day_of_week === 'SATURDAY').map((s) => Number(s.period_index)),
        ...(labSchedBefore.json.data.slots || []).filter((s) => s.day_of_week === 'SATURDAY').map((s) => Number(s.period_index))
      ]);
      const p1 = [7, 6, 5, 4, 3, 2, 1].find((p) => !busyPeriods.has(p));
      const p2 = [7, 6, 5, 4, 3, 2, 1].find((p) => p !== p1 && !busyPeriods.has(p));
      assert.ok(p1 && p2, 'Expected at least two free periods on SATURDAY for test slot sync');

      // Coordinator creates a lab class slot specifying room_id (auto-linking lab_id & is_laboratory = 1)
      const createRes = await api('/api/v1/admin/slots', {
        method: 'POST',
        token: tokens.coordCse,
        body: {
          section_id: 'CSE-SEM_7-D',
          day_of_week: 'SATURDAY',
          period_index: p1,
          subject_id: targetSubj.subject_id,
          faculty_id: '52171',
          room_id: targetLab.room_id
        }
      });
      assert.equal(createRes.status, 201, `Coordinator slot add failed: ${createRes.text}`);
      const slotId = createRes.json.data.slot_id;
      assert.equal(createRes.json.data.lab_id, targetLab.lab_id);
      assert.equal(createRes.json.data.is_laboratory, 1);

      // Verify immediate reflection across Student Section Timetable, Faculty Timetable & NON_TEACHING_STAFF Lab Timetable
      const secAfterAdd = await api('/api/v1/timetables/section?department=CSE&semester=SEM_7&section=D', {
        token: tokens.studentCse
      });
      assert.equal(secAfterAdd.status, 200);
      const secSlot = (secAfterAdd.json.data.slots || []).find((s) => s.slot_id === slotId);
      assert.ok(secSlot, 'Added slot must appear on Student Section Timetable');
      assert.equal(secSlot.faculty_id, '52171');
      assert.equal(secSlot.lab_id, targetLab.lab_id);

      const facAfterAdd = await api('/api/v1/staff/faculty/52171/timetable', { token: tokens.facultyCse });
      assert.equal((facAfterAdd.json.data.slots || []).some((s) => s.slot_id === slotId), true);

      const labAfterAdd = await api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/schedule`, {
        token: tokens.labStaffCse
      });
      const labSlot = (labAfterAdd.json.data.slots || []).find((s) => s.slot_id === slotId);
      assert.ok(labSlot, 'Added lab slot must appear on Non-Teaching Lab In-Charge Timetable');
      assert.equal(labSlot.section_id, 'CSE-SEM_7-D');

      // HOD alters period_index of the slot -> all 3 views stay synchronized immediately
      const alterRes = await api(`/api/v1/admin/slots/${encodeURIComponent(slotId)}`, {
        method: 'PUT',
        token: tokens.hodCse,
        body: { period_index: p2, lab_id: targetLab.lab_id }
      });
      assert.equal(alterRes.status, 200, `HOD alter slot failed: ${alterRes.text}`);
      assert.equal(Number(alterRes.json.data.period_index), p2);

      const secAfterAlter = await api('/api/v1/timetables/section?department=CSE&semester=SEM_7&section=D', {
        token: tokens.studentCse
      });
      assert.equal((secAfterAlter.json.data.slots || []).find((s) => s.slot_id === slotId)?.period_index, p2);

      const facAfterAlter = await api('/api/v1/staff/faculty/52171/timetable', { token: tokens.facultyCse });
      assert.equal((facAfterAlter.json.data.slots || []).find((s) => s.slot_id === slotId)?.period_index, p2);

      const labAfterAlter = await api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/schedule`, {
        token: tokens.labStaffCse
      });
      assert.equal((labAfterAlter.json.data.slots || []).find((s) => s.slot_id === slotId)?.period_index, p2);

      // Coordinator cleans up the slot -> removed cleanly from all 3 views
      const delRes = await api(`/api/v1/admin/slots/${encodeURIComponent(slotId)}`, {
        method: 'DELETE',
        token: tokens.coordCse
      });
      assert.equal(delRes.status, 200);

      const labAfterDel = await api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/schedule`, {
        token: tokens.labStaffCse
      });
      assert.equal((labAfterDel.json.data.slots || []).some((s) => s.slot_id === slotId), false);
    });

    it('regular timetable hours block lab bookings for all roles and confirmed bookings reflect in lab schedule & classroom weekly grid', async () => {
      const labsRes = await api('/api/v1/laboratories?scope=ALL&department=CSE', { token: tokens.hodCse });
      const targetLab = (labsRes.json.data || []).find((l) => l.department_id === 'CSE' && !l.has_active_maintenance);
      assert.ok(targetLab, 'Expected at least one non-maintenance CSE laboratory');

      const subjRes = await api('/api/v1/timetables/subjects?department=CSE&semester=SEM_7', { token: tokens.coordCse });
      const targetSubj = (subjRes.json.data || [])[0];
      assert.ok(targetSubj, 'Expected at least one SEM_7 CSE subject');

      const [secSched, facSched, labSched] = await Promise.all([
        api('/api/v1/timetables/section?department=CSE&semester=SEM_7&section=D', { token: tokens.coordCse }),
        api('/api/v1/staff/faculty/52171/timetable', { token: tokens.facultyCse }),
        api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/schedule`, { token: tokens.labStaffCse })
      ]);

      const busySat = new Set([
        ...(secSched.json.data.slots || []).filter((s) => s.day_of_week === 'SATURDAY').map((s) => Number(s.period_index)),
        ...(facSched.json.data.slots || []).filter((s) => s.day_of_week === 'SATURDAY').map((s) => Number(s.period_index)),
        ...(labSched.json.data.slots || []).filter((s) => s.day_of_week === 'SATURDAY').map((s) => Number(s.period_index)),
        ...(labSched.json.data.bookings || []).filter((b) => b.day_of_week === 'SATURDAY' && b.period_index != null).map((b) => Number(b.period_index))
      ]);

      // Find two adjacent free periods (pFree followed by pClass) on SATURDAY
      const pairStart = [1, 2, 3, 4, 5, 6].find((p) => !busySat.has(p) && !busySat.has(p + 1));
      assert.ok(pairStart, 'Expected two adjacent free SATURDAY periods');
      const pFree = pairStart;
      const pClass = pairStart + 1;

      // 1) Student submits a PENDING booking on pClass while pClass is still free
      const preSlotPending = await api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/bookings`, {
        method: 'POST',
        token: tokens.studentCse,
        body: {
          title: 'Pre-Timetable Pending Request',
          bookingDate: '2026-12-05',
          dayOfWeek: 'SATURDAY',
          periodIndex: pClass,
          durationPeriods: 1
        }
      });
      assert.equal(preSlotPending.status, 201, `Pre-slot booking failed: ${preSlotPending.text}`);
      const pendingId = preSlotPending.json.data.bookingId || preSlotPending.json.data.booking_id;

      // 2) Coordinator schedules a regular published timetable class at pClass
      const slotRes = await api('/api/v1/admin/slots', {
        method: 'POST',
        token: tokens.coordCse,
        body: {
          section_id: 'CSE-SEM_7-D',
          day_of_week: 'SATURDAY',
          period_index: pClass,
          subject_id: targetSubj.subject_id,
          faculty_id: '52171',
          room_id: targetLab.room_id
        }
      });
      assert.equal(slotRes.status, 201, `Slot creation failed: ${slotRes.text}`);
      const regularSlotId = slotRes.json.data.slot_id;

      // 3) Approving the previously pending request MUST fail with 409 because a regular timetable hour now occupies pClass
      const approveBlocked = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(pendingId)}/approval`, {
        method: 'PUT',
        token: tokens.hodCse,
        body: { action: 'APPROVE' }
      });
      assert.equal(approveBlocked.status, 409, `Expected 409 approval conflict, got ${approveBlocked.status}: ${approveBlocked.text}`);

      // Clean up the pending request
      await api(`/api/v1/laboratories/bookings/${encodeURIComponent(pendingId)}`, {
        method: 'DELETE',
        token: tokens.studentCse
      });

      // 4) Direct booking attempts on pClass MUST return 409 across all roles and endpoints
      for (const [label, tok] of [
        ['STUDENT', tokens.studentCse],
        ['TEACHING_STAFF', tokens.facultyCse],
        ['NON_TEACHING_STAFF', tokens.labStaffCse],
        ['DEPT_ADMIN', tokens.hodCse]
      ]) {
        const blocked = await api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/bookings`, {
          method: 'POST',
          token: tok,
          body: {
            title: `Blocked ${label} Booking`,
            bookingDate: '2026-12-05',
            dayOfWeek: 'SATURDAY',
            periodIndex: pClass,
            durationPeriods: 1
          }
        });
        assert.equal(blocked.status, 409, `${label} booking during regular hour should return 409, got ${blocked.status}`);
      }

      const planEventBlocked = await api('/api/v1/availability/plan-event', {
        method: 'POST',
        token: tokens.coordCse,
        body: {
          facilityId: targetLab.room_id,
          title: 'Blocked Event Over Class',
          bookingDate: '2026-12-05',
          dayOfWeek: 'SATURDAY',
          periodIndex: pClass,
          duration: 1
        }
      });
      assert.equal(planEventBlocked.status, 409);

      // Continuous block starting on pFree covering pClass MUST also fail with 409
      const spanBlocked = await api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/bookings`, {
        method: 'POST',
        token: tokens.hodCse,
        body: {
          title: 'Overlapping 2-Hour Block',
          bookingDate: '2026-12-05',
          dayOfWeek: 'SATURDAY',
          periodIndex: pFree,
          durationPeriods: 2
        }
      });
      assert.equal(spanBlocked.status, 409);

      // 5) Confirmed extra booking on truly vacant pFree MUST appear inside lab schedule bookings & weekly grid
      const confirmedBook = await api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/bookings`, {
        method: 'POST',
        token: tokens.hodCse,
        body: {
          title: 'IEEE Robotics Workshop',
          bookingType: 'WORKSHOP',
          bookingDate: '2026-12-05',
          dayOfWeek: 'SATURDAY',
          periodIndex: pFree,
          durationPeriods: 1
        }
      });
      assert.equal(confirmedBook.status, 201, `Confirmed booking failed: ${confirmedBook.text}`);
      const confirmedBookingId = confirmedBook.json.data.bookingId || confirmedBook.json.data.booking_id;
      assert.equal(confirmedBook.json.data.status, 'CONFIRMED');

      const [schedWithBooking, facWeekly] = await Promise.all([
        api(`/api/v1/laboratories/${encodeURIComponent(targetLab.lab_id)}/schedule`, { token: tokens.labStaffCse }),
        api(`/api/v1/availability/facility/${encodeURIComponent(targetLab.room_id)}/weekly`, { token: tokens.coordCse })
      ]);

      const reflectedBooking = (schedWithBooking.json.data.bookings || []).find((b) => b.booking_id === confirmedBookingId);
      assert.ok(reflectedBooking, 'Confirmed booking must be returned in /laboratories/:id/schedule for weekly grid');
      assert.equal(reflectedBooking.status, 'CONFIRMED');
      assert.equal(Number(reflectedBooking.period_index), pFree);

      const gridCellClass = facWeekly.json.data.grid?.SATURDAY?.[pClass];
      assert.equal(gridCellClass?.status, 'OCCUPIED');
      assert.equal(gridCellClass?.slot?.slot_id, regularSlotId);
      assert.equal(gridCellClass?.slot?.section_id, 'CSE-SEM_7-D');

      const gridCellEvent = facWeekly.json.data.grid?.SATURDAY?.[pFree];
      assert.equal(gridCellEvent?.status, 'EVENT');
      assert.equal(gridCellEvent?.booking?.title, 'IEEE Robotics Workshop');

      assert.equal(seededStaffCountBeforeTests, 0, 'Production bootstrap must start with 0 pre-loaded faculty');
      assert.equal(seededDocsCountBeforeTests, 0, 'Production bootstrap must start with 0 uploaded timetable documents');
      assert.equal(seededSlotsCountBeforeTests, 0, 'Production bootstrap must start with 0 pre-loaded timetable slots');

      // Clean up test booking & slot
      await api(`/api/v1/laboratories/bookings/${encodeURIComponent(confirmedBookingId)}`, {
        method: 'DELETE',
        token: tokens.hodCse
      });
      await api(`/api/v1/admin/slots/${encodeURIComponent(regularSlotId)}`, {
        method: 'DELETE',
        token: tokens.coordCse
      });
    });

    it('supports section=ALL aggregation across all sections in a semester', async () => {
      const resAll = await api('/api/v1/timetables/section?department=CSE&semester=SEM_7&section=ALL', {
        token: tokens.coordCse
      });
      assert.equal(resAll.status, 200);
      assert.equal(resAll.json.success, true);
      assert.ok(Array.isArray(resAll.json.data.slots));
    });
  });

  describe('11. Production-Scale Infrastructure (Refresh Rotation, Cache, Migrations, Async Queue, Telemetry & Archival)', () => {
    it('issues HttpOnly refresh cookies, rotates tokens with reuse detection, and enforces distributed logout revocation', async () => {
      const loginResp = await api('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'COORD002', password: ADMIN_PASS }
      });
      assert.equal(loginResp.status, 200);
      const setCookieRaw = loginResp.headers.get('set-cookie') || '';
      const cookieMatch = setCookieRaw.match(/gmritdu_refresh_token=([^;]+)/);
      assert.ok(cookieMatch, `Expected HttpOnly gmritdu_refresh_token cookie in login response, got: ${setCookieRaw}`);
      assert.ok(/httponly/i.test(setCookieRaw));
      const refreshCookie1 = `gmritdu_refresh_token=${cookieMatch[1]}`;

      // Exchange refresh cookie -> receives rotated access JWT & new refresh cookie
      const refreshResp = await api('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { Cookie: refreshCookie1 }
      });
      assert.equal(refreshResp.status, 200, `Refresh exchange failed: ${refreshResp.text}`);
      assert.ok(refreshResp.json.data.token);
      const setCookie2 = refreshResp.headers.get('set-cookie') || '';
      const cookieMatch2 = setCookie2.match(/gmritdu_refresh_token=([^;]+)/);
      assert.ok(cookieMatch2);
      const refreshCookie2 = `gmritdu_refresh_token=${cookieMatch2[1]}`;
      assert.notEqual(refreshCookie2, refreshCookie1);

      // Replaying already-rotated cookie 1 must trigger family revocation (401 REFRESH_TOKEN_REUSE_DETECTED)
      const replayResp = await api('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { Cookie: refreshCookie1 }
      });
      assert.equal(replayResp.status, 401);
      assert.equal(replayResp.json.error, 'REFRESH_TOKEN_REUSE_DETECTED');

      // Cookie 2 in the compromised family must now also be rejected
      const poisonedResp = await api('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { Cookie: refreshCookie2 }
      });
      assert.equal(poisonedResp.status, 401);

      // Logout must immediately revoke access JWT across checks
      const logoutResp = await api('/api/v1/auth/logout', {
        method: 'POST',
        token: refreshResp.json.data.token
      });
      assert.equal(logoutResp.status, 200);

      const postLogoutMe = await api('/api/v1/auth/me', {
        token: refreshResp.json.data.token
      });
      assert.equal(postLogoutMe.status, 401);
    });

    it('tracks versioned SQL migrations, exposes observability headers/telemetry, accelerates repeated reads via L1/L2 cache, and supports async ingestion queue + audit archival', async () => {
      const migrations = await db.all('SELECT filename FROM public.schema_migrations ORDER BY filename ASC');
      assert.ok(migrations.some((m) => m.filename === '20261112000000_initial_schema.sql'));
      assert.ok(migrations.some((m) => m.filename === '20261204000001_production_scale_tables.sql'));

      // Verify X-Trace-Id, X-Response-Time, and L1 cache hit progression
      const hBefore = await api('/api/v1/health');
      assert.equal(hBefore.status, 200);
      assert.ok(hBefore.headers.get('x-trace-id'));
      assert.ok(hBefore.headers.get('x-response-time'));
      assert.ok(hBefore.json.redis);
      assert.ok(hBefore.json.cache);
      assert.ok(hBefore.json.database.metrics);

      const d1 = await api('/api/v1/departments', { token: tokens.superAdmin });
      const d2 = await api('/api/v1/departments', { token: tokens.superAdmin });
      assert.equal(d1.status, 200);
      assert.equal(d2.status, 200);

      const hAfter = await api('/api/v1/health');
      assert.ok(hAfter.json.cache.l1Hits > hBefore.json.cache.l1Hits, 'Repeat department read should increment L1 cache hits');

      // Async timetable CSV ingestion job (?async=true -> 202 -> COMPLETED)
      const csvContent = 'DAY,PERIOD,SEMESTER,SECTION,SUBJECT_CODE,SUBJECT_NAME,FACULTY,ROOM\nMONDAY,1,SEM_7,D,CS701,Cloud Computing,Dr. Async Tester,5-S-01\n';
      const formData = new FormData();
      formData.append('departmentId', 'CSE');
      formData.append('file', new Blob([csvContent], { type: 'text/csv' }), 'async_cloud_test.csv');

      const uploadRes = await fetch(`${baseUrl}/api/v1/timetables/ingest/upload?async=true`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.coordCse}` },
        body: formData
      });
      const uploadJson = await uploadRes.json();
      assert.equal(uploadRes.status, 202, `Expected 202 queued ingestion, got ${uploadRes.status}: ${JSON.stringify(uploadJson)}`);
      const jobId = uploadJson.data.jobId;
      assert.ok(jobId);

      let completedJob = null;
      for (let i = 0; i < 20; i++) {
        const poll = await api(`/api/v1/timetables/ingest/jobs/${encodeURIComponent(jobId)}`, { token: tokens.coordCse });
        assert.equal(poll.status, 200);
        if (poll.json.data.status === 'COMPLETED') {
          completedJob = poll.json.data;
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(completedJob, 'Async ingestion job must transition to COMPLETED');
      assert.ok(completedJob.file_sha256);
      assert.ok(completedJob.doc_id);

      // Clean up staged doc created by async test
      await api(`/api/v1/timetables/ingest/staged/${encodeURIComponent(completedJob.doc_id)}`, {
        method: 'DELETE',
        token: tokens.coordCse
      });

      // Verify audit log archival helper runs cleanly without errors
      const archiveStats = await archiveOldLogs({ auditRetentionDays: 90, telemetryRetentionDays: 30 });
      assert.equal(typeof archiveStats.archivedAuditCount, 'number');
    });

    it('delivers fast cached reads across hot endpoints (staff, labs, subjects, events, role-dashboard & availability)', async () => {
      const hBefore = await api('/api/v1/health');
      const startHits = hBefore.json.cache.l1Hits;

      const endpoints = [
        '/api/v1/staff?department=CSE&category=TEACHING',
        '/api/v1/laboratories?department=CSE',
        '/api/v1/timetables/subjects?department=CSE',
        '/api/v1/events',
        '/api/v1/availability/role-dashboard?dayOfWeek=MONDAY&periodIndex=1'
      ];

      // Cold warmup + rapid repeat batch in parallel
      await Promise.all(endpoints.map((ep) => api(ep, { token: tokens.deanSoac })));
      const t0 = performance.now();
      const repeatResults = await Promise.all(endpoints.map((ep) => api(ep, { token: tokens.deanSoac })));
      const elapsedMs = performance.now() - t0;

      for (const res of repeatResults) {
        assert.equal(res.status, 200);
        assert.ok(res.headers.get('x-response-time'));
      }

      const hAfter = await api('/api/v1/health');
      assert.ok(hAfter.json.cache.l1Hits >= startHits + endpoints.length, 'Expected L1 cache hits across all hot endpoints');
      assert.ok(elapsedMs < 1000, `Cached parallel batch exceeded budget (${elapsedMs.toFixed(1)}ms)`);
    });

    it('extracts merged-cell Excel matrices with breaks, stacked sections & legend tables, plus multi-line PDF timetables & AI payload normalization', async () => {
      const XLSX = require('xlsx');
      const { normalizeAiPayload } = require('../src/services/aiTimetableExtractor');

      // 1) Multi-section stacked Excel matrix with Break/Lunch columns, merged 2-period continuous Lab (P5:P6), and bottom Legend Table
      const aoa = [
        ['GMRITDU — DEPARTMENT OF CSE — 5th SEMESTER'],
        ['Section: A Room: 5-S-09'],
        ['DAY', '09:00-10:00', '10:00-11:00', 'TEA BREAK', '11:10-12:10', '12:10-13:10', 'LUNCH', '14:00-15:00', '15:00-16:00', '16:00-17:00'],
        ['MON', '23CS503', '23CS504', 'BREAK', '23CS505', '-', 'LUNCH', '23CS507', '', ''],
        ['Section: B Room: 5-S-02'],
        ['DAY', 'P1', 'P2', 'TEA', 'P3', 'P4', 'LUNCH', 'P5', 'P6', 'P7'],
        ['TUE', '23CS503', '-', 'BREAK', '23CS504', '-', 'LUNCH', '-', '-', '-'],
        [],
        ['COURSE CODE', 'SUBJECT NAME', 'FACULTY NAME', 'ROOM'],
        ['23CS503', 'Computer Networks', 'Dr. K. Ramesh', '5-S-09'],
        ['23CS507', 'Artificial Intelligence & ML Lab', 'Dr. S. Devi', '5-G-07']
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      // Horizontal merge for 23CS507 lab spanning Period 5 (col 7) through Period 6 (col 8) on row 3
      ws['!merges'] = [{ s: { r: 3, c: 7 }, e: { r: 3, c: 8 } }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'SEM 5 TIMETABLE');
      const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      const formXlsx = new FormData();
      formXlsx.append('departmentId', 'CSE');
      formXlsx.append('file', new Blob([xlsxBuf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'sem5_matrix_merged.xlsx');

      const xlsxUpload = await fetch(`${baseUrl}/api/v1/timetables/ingest/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.coordCse}` },
        body: formXlsx
      });
      const xlsxJson = await xlsxUpload.json();
      assert.equal(xlsxUpload.status, 201, `Excel matrix upload failed: ${JSON.stringify(xlsxJson)}`);
      const xSlots = xlsxJson.data.allSlots || [];

      const secAP5 = xSlots.find((s) => s.section_id === 'CSE-SEM_5-A' && s.day_of_week === 'MONDAY' && s.period_index === 5);
      const secAP6 = xSlots.find((s) => s.section_id === 'CSE-SEM_5-A' && s.day_of_week === 'MONDAY' && s.period_index === 6);
      assert.ok(secAP5 && secAP6, 'Merged 2-hour lab across P5 and P6 must produce BOTH continuous periods cleanly');
      assert.equal(secAP5.is_laboratory, 1);
      assert.equal(secAP6.is_laboratory, 1);
      assert.equal(secAP5.faculty_name, 'Dr. S. Devi');

      const secAP1 = xSlots.find((s) => s.section_id === 'CSE-SEM_5-A' && s.day_of_week === 'MONDAY' && s.period_index === 1);
      assert.equal(secAP1?.faculty_name, 'Dr. K. Ramesh');
      const secBP3 = xSlots.find((s) => s.section_id === 'CSE-SEM_5-B' && s.day_of_week === 'TUESDAY' && s.period_index === 3);
      assert.ok(secBP3, 'Stacked Section B after Break columns must extract cleanly');

      await api(`/api/v1/timetables/ingest/staged/${encodeURIComponent(xlsxJson.data.docId)}`, {
        method: 'DELETE',
        token: tokens.coordCse
      });

      // 2) Real PDF upload test (generates valid minimal 1-page PDF stream parsed by pdf-parse)
      const pdfLines = [
        'Department: CSE',
        'Semester: 5',
        'Section: C',
        'Room: 5-S-03',
        'MON   23CS503   TEA   23CS507',
        '23CS503 | Computer Networks | Dr. K. Ramesh | 5-S-03',
        '23CS507 | AI and ML Lab | Dr. S. Devi | 5-G-07'
      ];
      const streamOps = 'BT /F1 10 Tf 40 740 Td ' + pdfLines.map((l) => `(${l.replace(/[()\\]/g, '')}) Tj 0 -18 Td`).join(' ') + ' ET';
      const objs = [
        '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
        '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
        '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
        `4 0 obj << /Length ${Buffer.byteLength(streamOps, 'utf8')} >> stream\n${streamOps}\nendstream endobj\n`,
        '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n'
      ];
      let pdfStr = '%PDF-1.4\n';
      const offsets = [];
      for (const obj of objs) {
        offsets.push(Buffer.byteLength(pdfStr, 'utf8'));
        pdfStr += obj;
      }
      const xrefOffset = Buffer.byteLength(pdfStr, 'utf8');
      pdfStr += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
      for (const off of offsets) {
        pdfStr += `${String(off).padStart(10, '0')} 00000 n \n`;
      }
      pdfStr += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

      const formPdf = new FormData();
      formPdf.append('departmentId', 'CSE');
      formPdf.append('file', new Blob([Buffer.from(pdfStr, 'utf8')], { type: 'application/pdf' }), 'sem5_secC_timetable.pdf');

      const pdfUpload = await fetch(`${baseUrl}/api/v1/timetables/ingest/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.coordCse}` },
        body: formPdf
      });
      const pdfJson = await pdfUpload.json();
      assert.equal(pdfUpload.status, 201, `PDF timetable extraction failed: ${JSON.stringify(pdfJson)}`);
      assert.ok((pdfJson.data.allSlots || []).length >= 2);
      const pdfLabSlot = (pdfJson.data.allSlots || []).find((s) => s.period_index === 2);
      assert.equal(pdfLabSlot?.is_laboratory, 1);
      assert.equal(pdfLabSlot?.faculty_name, 'Dr. S. Devi');

      await api(`/api/v1/timetables/ingest/staged/${encodeURIComponent(pdfJson.data.docId)}`, {
        method: 'DELETE',
        token: tokens.coordCse
      });

      // 3) AI structured payload normalization verification
      const aiNorm = normalizeAiPayload({
        academicYear: '2026-27',
        semesterNumber: 5,
        slots: [
          { day: 'wed', period: 5, section: 'D', subject_code: '23CS507', subject_name: 'AI & ML Lab', faculty_name: 'Dr. S. Devi', room: '5-G-07', is_laboratory: true }
        ]
      }, 'CSE');
      assert.equal(aiNorm?.slots?.[0]?.day_of_week, 'WEDNESDAY');
      assert.equal(aiNorm?.slots?.[0]?.section_id, 'CSE-SEM_5-D');
      assert.equal(aiNorm?.slots?.[0]?.is_laboratory, true);
    });
  });
});
