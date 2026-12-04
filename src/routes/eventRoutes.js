const express = require('express');
const router = express.Router();
const {
  getAcademicEvents,
  checkDateScheduleStatus,
  createAcademicEvent,
  updateAcademicEvent,
  deleteAcademicEvent,
  updateEventStatus
} = require('../services/eventService');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getSchoolDepartments, assertDepartmentScope } = require('../services/departmentService');
const { db } = require('../config/database');

function normalizeEventDepartment(raw) {
  if (raw === undefined || raw === null) return null;
  const normalized = String(raw).trim().toUpperCase();
  if (!normalized || normalized === 'ALL') return null;
  return normalized;
}

async function resolveCreateEventScope(reqUser, body = {}) {
  const payload = { ...body };
  const normalizedDept = normalizeEventDepartment(payload.department_id ?? payload.departmentId);
  payload.departmentId = normalizedDept;
  payload.department_id = normalizedDept;

  if (reqUser.role === 'SUPER_ADMIN' || !normalizedDept) {
    // Allow Coordinator, HOD, Dean, and Admin roles to publish Campus-Wide Official Holidays & Academic Calendar Milestones.
    return payload;
  }

  await assertDepartmentScope(
    reqUser,
    normalizedDept,
    'Forbidden: Cannot create an academic event outside your department or school scope.'
  );
  return payload;
}

async function assertExistingEventScope(reqUser, eventId, requestedBody = null) {
  const cur = await db.get('SELECT * FROM academic_events WHERE event_id = $1', [eventId]);
  if (!cur) {
    const err = new Error(`Academic event '${eventId}' not found.`);
    err.status = 404;
    throw err;
  }

  if (reqUser.role !== 'SUPER_ADMIN') {
    // Campus-wide Official Holidays & Milestones (department_id IS NULL) are editable by Coordinator, HOD, and Dean roles.
    if (cur.department_id) {
      await assertDepartmentScope(
        reqUser,
        cur.department_id,
        'Forbidden: Academic event is outside your department or school scope.'
      );
    }
    if (requestedBody && (requestedBody.departmentId !== undefined || requestedBody.department_id !== undefined)) {
      const nextDept = normalizeEventDepartment(requestedBody.departmentId ?? requestedBody.department_id);
      if (nextDept) {
        await assertDepartmentScope(
          reqUser,
          nextDept,
          'Forbidden: Cannot reassign an academic event outside your department or school scope.'
        );
      }
    }
  }
  return cur;
}

// GET /api/v1/events - List academic calendar events, holidays & exams (restricted from Students)
router.get('/', async (req, res) => {
  try {
    if (req.user && req.user.role === 'STUDENT') {
      return res.status(403).json({
        success: false,
        error: 'FORBIDDEN',
        message: 'Institutional Calendar & Exam Windows management is restricted for student accounts.'
      });
    }
    const { department, type, date, school } = req.query;
    const filter = { eventType: type, date };
    if (school) {
      // School-wide Dean scope: events of the school's departments plus campus-wide events.
      filter.departmentIds = await getSchoolDepartments(school);
    } else {
      filter.departmentId = department;
    }
    const events = await getAcademicEvents(filter);
    res.json({
      success: true,
      count: events.length,
      data: events
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'SERVER_ERROR',
      message: err.message
    });
  }
});

// GET /api/v1/events/check-date - Returns whether today/date is a Holiday, Exam, or Regular class day
router.get('/check-date', async (req, res) => {
  try {
    const { date, department, semester } = req.query;
    const status = await checkDateScheduleStatus(date, department, semester);
    res.json({
      success: true,
      data: status
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'SERVER_ERROR',
      message: err.message
    });
  }
});

// POST /api/v1/events - Create new institutional event / holiday / exam window
router.post('/', requireAuth, requireRole(['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR']), async (req, res) => {
  try {
    const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
    const scopedPayload = await resolveCreateEventScope(req.user, req.body || {});
    const newEvent = await createAcademicEvent(scopedPayload, req.user, ip);
    res.status(201).json({
      success: true,
      message: 'Institutional academic event created successfully.',
      data: newEvent
    });
  } catch (err) {
    res.status(err.status || 400).json({
      success: false,
      error: err.status === 403 ? 'FORBIDDEN' : 'CREATION_FAILED',
      message: err.message
    });
  }
});

// PATCH /api/v1/events/:id/status
router.patch('/:id/status', requireAuth, requireRole(['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR']), async (req, res) => {
  try {
    await assertExistingEventScope(req.user, req.params.id);
    const { status } = req.body;
    const result = await updateEventStatus(req.params.id, status);
    res.json({
      success: true,
      message: `Event status updated to ${status}.`,
      data: result
    });
  } catch (err) {
    res.status(err.status || 400).json({
      success: false,
      error: err.status === 403 ? 'FORBIDDEN' : err.status === 404 ? 'NOT_FOUND' : 'UPDATE_FAILED',
      message: err.message
    });
  }
});

// DELETE /api/v1/events/:id - Delete institutional event / holiday / exam window
router.delete('/:id', requireAuth, requireRole(['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR']), async (req, res) => {
  try {
    await assertExistingEventScope(req.user, req.params.id);
    const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
    const result = await deleteAcademicEvent(req.params.id, req.user, ip);
    res.json({
      success: true,
      message: result.message,
      data: result
    });
  } catch (err) {
    const isNotFound = err.status === 404 || (err.message && err.message.includes('not found'));
    res.status(err.status || (isNotFound ? 404 : 400)).json({
      success: false,
      error: err.status === 403 ? 'FORBIDDEN' : isNotFound ? 'NOT_FOUND' : 'DELETE_FAILED',
      message: err.message
    });
  }
});

router.put('/:id', requireAuth, requireRole(['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR']), async (req, res) => {
  try {
    await assertExistingEventScope(req.user, req.params.id, req.body || {});
    const updated = await updateAcademicEvent(req.params.id, req.body || {});
    res.json({ status: 'success', data: updated });
  } catch (err) {
    res.status(err.status || 500).json({ status: 'error', message: err.message });
  }
});

module.exports = router;
