process.env.NODE_ENV = 'test';
process.env.PG_ENGINE = 'pglite';
process.env.DATABASE_URL = 'pglite://memory';
process.env.JWT_SECRET = 'gmritdu-test-suite-high-entropy-secret-2026!';
process.env.ALLOWED_ORIGIN = 'http://localhost:3000';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../server');
const { db, closePool } = require('../src/config/database');
const { initiateRecovery, verifyOtpCode } = require('../src/services/passwordRecoveryService');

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
  before(async () => {
    await app.bootstrap();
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
    tokens.coordCse = (await loginAs('COORD002', ADMIN_PASS)).token;
    tokens.deanSoac = (await loginAs('DEAN001', ADMIN_PASS)).token;
    tokens.facultyCse = (await loginAs('52171', FACULTY_PASS)).token;
    tokens.labStaffCse = (await loginAs('50008', FACULTY_PASS)).token;
    tokens.studentCse = (await loginAs('24341A0502', STUDENT_PASS)).token;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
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
          { variant: 'EMAIL_OTP', identifier: '24341A0502' },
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
          { variant: 'EMAIL_OTP', identifier: '24341A0502' },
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

      const approveRes = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(labBookingId)}/approval`, {
        method: 'PUT',
        token: tokens.superAdmin,
        body: { action: 'APPROVE' }
      });
      assert.equal(approveRes.status, 200);

      const facBookings = await api(`/api/v1/availability/bookings?facilityId=${encodeURIComponent(freeLab.room_id)}`);
      assert.equal(facBookings.status, 200);
      assert.ok(facBookings.json.data.some((b) => b.booking_id === labBookingId && b.status === 'CONFIRMED'));

      const delRes = await api(`/api/v1/laboratories/bookings/${encodeURIComponent(labBookingId)}`, {
        method: 'DELETE',
        token: tokens.superAdmin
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

      const approveSub = await api(`/api/v1/substitutions/${subId}/status`, {
        method: 'PATCH',
        token: tokens.hodCse,
        body: { status: 'APPROVED' }
      });
      assert.equal(approveSub.status, 200);

      const delSub = await api(`/api/v1/substitutions/${subId}`, {
        method: 'DELETE',
        token: tokens.hodCse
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

      const delEv = await api(`/api/v1/events/${eventId}`, {
        method: 'DELETE',
        token: tokens.superAdmin
      });
      assert.equal(delEv.status, 200);
    });

    it('routes feedback by scope, blocks cross-dept HOD status changes, checks SSE stream auth, and validates blockchain integrity', async () => {
      const fb = await api('/api/v1/feedback', {
        method: 'POST',
        token: tokens.studentCse,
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
      assert.equal(crossPatch.status, 400);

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
        { id: '24341A0502', pass: STUDENT_PASS, role: 'STUDENT', dept: 'CSE', sectionId: 'CSE-SEM_3-A' },
        { id: '24341a0502@gmrit.edu.in', pass: STUDENT_PASS, role: 'STUDENT', dept: 'CSE', sectionId: 'CSE-SEM_3-A' }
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

      // 5. STUDENT: own bookings/feedback/section work; substitutions, admin users, lab incident creation & feedback triage blocked (403)
      const stuBookings = await api('/api/v1/laboratories/all-bookings', { token: tokens.studentCse });
      assert.equal(stuBookings.status, 200);
      const stuFeedback = await api('/api/v1/feedback', { token: tokens.studentCse });
      assert.equal(stuFeedback.status, 200);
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
  });

  describe('10. Cloud & Container Resilience — Unreachable External Postgres Fallback', () => {
    it('falls back cleanly to embedded PGlite when an external PostgreSQL / Supabase URL fails with connection or tenant errors', () => {
      const { execFileSync } = require('node:child_process');
      const probeScript = [
        "const { initializeSchema, getDatabaseInfo, closePool } = require('./src/config/database');",
        '(async () => {',
        '  await initializeSchema();',
        '  const info = getDatabaseInfo();',
        '  if (!info.engine.includes("PGlite") || !info.initialized) {',
        '    throw new Error("Expected PGlite fallback, got " + JSON.stringify(info));',
        '  }',
        '  await closePool();',
        '  console.log("FALLBACK_OK:" + info.engine);',
        '})().catch((e) => { console.error(e); process.exit(1); });'
      ].join('\n');

      const out = execFileSync(process.execPath, ['-e', probeScript], {
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PG_ENGINE: '',
          PG_REQUIRE_EXTERNAL: '',
          DATABASE_URL: 'postgresql://postgres.deadtenant:badpass@127.0.0.1:59999/postgres',
          JWT_SECRET: 'prod-fallback-test-secret-with-32-plus-chars'
        },
        encoding: 'utf8',
        timeout: 15000
      });
      assert.match(out, /FALLBACK_OK:PostgreSQL \(PGlite Embedded\)/);
    });
  });
});
