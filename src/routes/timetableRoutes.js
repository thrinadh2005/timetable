const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const {
  getAcademicHierarchy,
  getSectionTimetable,
  getFacultyNavigatorData,
  resolveStudentEnrolledSection,
  getFacultyWorkloadMatrix
} = require('../services/timetableService');
const { validateSlotConflict } = require('../services/conflictService');
const { requireAuth, requireRole } = require('../middleware/auth');
const { db } = require('../config/database');
const { getDeanSchoolScope, getSchoolDepartments, assertDepartmentScope } = require('../services/departmentService');
const { getOrSet, invalidateAcademicCaches } = require('../services/cacheService');

// Student Personal Section Timetable (auto-scoped to enrolled cohort)
router.get('/my-section', requireAuth, async (req, res) => {
  try {
    const user = req.user;
    let enrolled = null;
    if (user.sectionId && typeof user.sectionId === 'string' && user.sectionId.includes('-')) {
      const parts = user.sectionId.split('-');
      if (parts.length >= 3) {
        const sem = parts[1];
        const sec = parts.slice(2).join('-');
        enrolled = {
          department: parts[0],
          semester: sem,
          section: sec,
          sectionId: user.sectionId,
          label: `${sem.replace('SEM_', 'Sem ')} Section ${sec}`
        };
      }
    }
    if (!enrolled) {
      enrolled = resolveStudentEnrolledSection(user.pnr || user.pnrno, user.email);
      if (user.departmentId) {
        // Honour registered department when no explicit section override exists
        if (!enrolled.departmentExplicit && user.departmentId !== 'CSE' && !String(user.email || '').includes('cse')) {
          enrolled = {
            ...enrolled,
            department: user.departmentId,
            sectionId: `${user.departmentId}-${enrolled.semester}-${enrolled.section}`
          };
        }
      }
    }
    const result = await getSectionTimetable(enrolled.department, enrolled.semester, enrolled.section);

    res.json({
      success: true,
      enrolledCohort: enrolled,
      data: result
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'ENROLLED_TIMETABLE_ERROR',
      message: err.message
    });
  }
});

// Faculty Workload Matrix & Overload Analysis (AICTE / Autonomous Governance)
router.get('/faculty-workload', async (req, res) => {
  try {
    const dept = String(req.query.department || req.query.dept || 'CSE').trim().toUpperCase();
    const workload = await getOrSet(`workload:${dept}`, 25, () => getFacultyWorkloadMatrix(dept));
    res.json({
      success: true,
      department: dept,
      count: workload.length,
      data: workload
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'WORKLOAD_QUERY_ERROR',
      message: err.message
    });
  }
});

router.get('/subjects', async (req, res) => {
  try {
    const { department, semester } = req.query;
    const normDept = department && department !== 'ALL' ? String(department).trim().toUpperCase() : 'ALL';
    const normSem = semester && semester !== 'ALL' ? String(semester).trim().toUpperCase() : 'ALL';
    const subjects = await getOrSet(`subjects:${normDept}:${normSem}`, 45, async () => {
      let query = 'SELECT * FROM subjects';
      const params = [];
      const clauses = [];
      if (normDept !== 'ALL') {
        params.push(normDept);
        clauses.push(`department_id = $${params.length}`);
      }
      if (normSem !== 'ALL') {
        params.push(normSem);
        clauses.push(`semester_id = $${params.length}`);
      }
      if (clauses.length > 0) {
        query += ' WHERE ' + clauses.join(' AND ');
      }
      query += ' ORDER BY subject_code ASC';
      return db.all(query, params);
    });
    res.json({
      success: true,
      data: subjects
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'SUBJECTS_QUERY_ERROR',
      message: err.message
    });
  }
});

// Authoritative section directory (department × semester → A/B/C/D cohorts).
// Powers role-scoped dropdowns and the read-only cross-department timetable viewer.
router.get('/sections', async (req, res) => {
  try {
    const { department, semester } = req.query;
    const normDept = department && department !== 'ALL' ? String(department).trim().toUpperCase() : 'ALL';
    const normSem = semester && semester !== 'ALL' ? String(semester).trim().toUpperCase() : 'ALL';
    const sections = await getOrSet(`sections:${normDept}:${normSem}`, 45, async () => {
      const clauses = [];
      const params = [];
      if (normDept !== 'ALL') {
        params.push(normDept);
        clauses.push(`s.department_id = $${params.length}`);
      }
      if (normSem !== 'ALL') {
        params.push(normSem);
        clauses.push(`s.semester_id = $${params.length}`);
      }
      let query = `
        SELECT s.section_id, s.department_id, s.semester_id, s.section_name, s.student_count,
               s.default_room_id, r.room_number AS default_room_number
        FROM sections s
        LEFT JOIN rooms r ON s.default_room_id = r.room_id
      `;
      if (clauses.length > 0) query += ' WHERE ' + clauses.join(' AND ');
      query += ' ORDER BY s.department_id ASC, s.semester_id ASC, s.section_name ASC';
      return db.all(query, params);
    });
    res.json({
      success: true,
      count: sections.length,
      data: sections
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'SECTIONS_QUERY_ERROR',
      message: err.message
    });
  }
});

// Published/draft timetable versions (department-scoped) for form dropdowns.
router.get('/versions', async (req, res) => {
  try {
    const { department } = req.query;
    const normDept = department && department !== 'ALL' ? String(department).trim().toUpperCase() : 'ALL';
    const versions = await getOrSet(`versions:${normDept}`, 45, async () => {
      let query = 'SELECT version_id, department_id, academic_session, version_number, status, effective_from FROM timetable_versions';
      const params = [];
      if (normDept !== 'ALL') {
        params.push(normDept);
        query += ` WHERE department_id = $${params.length}`;
      }
      query += ' ORDER BY department_id ASC, version_number DESC';
      return db.all(query, params);
    });
    res.json({
      success: true,
      count: versions.length,
      data: versions
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'VERSIONS_QUERY_ERROR',
      message: err.message
    });
  }
});

router.get('/hierarchy', async (req, res) => {
  try {
    // `school` narrows to one academic school (Dean); `department` narrows to one department.
    const hierarchy = await getAcademicHierarchy(req.query.school || null, req.query.department || null);
    res.json({
      success: true,
      data: hierarchy
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'SERVER_ERROR',
      message: err.message
    });
  }
});

router.get('/section', async (req, res) => {
  try {
    const { department, semester, section } = req.query;
    if (!department || !semester || !section) {
      return res.status(400).json({
        success: false,
        error: 'MISSING_PARAMETERS',
        message: 'Parameters department, semester, and section are required.'
      });
    }

    const result = await getSectionTimetable(department, semester, section);
    if (!result) {
      return res.status(404).json({
        success: false,
        error: 'SECTION_NOT_FOUND',
        message: `Section ${department} ${semester} ${section} does not exist.`
      });
    }

    res.json({
      success: true,
      data: result
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'SERVER_ERROR',
      message: err.message
    });
  }
});

// Period-Wise Faculty Navigator (integrated with Timetable, Substitutions & Labs; redacts private fields for Students)
router.get('/faculty-navigator', requireAuth, async (req, res) => {
  try {
    const { day, period, department, school, labId, subjectId } = req.query;
    const targetDept = req.user.role === 'SUPER_ADMIN'
      ? (department || 'ALL')
      : req.user.role === 'DEAN'
        ? (department || 'ALL')
        : (req.user.departmentId || department || 'CSE');
    const targetSchool = req.user.role === 'DEAN' ? (school || req.user.schoolId || null) : (school || null);

    const data = await getFacultyNavigatorData({
      dayOfWeek: day || 'MONDAY',
      periodIndex: period || null,
      departmentId: targetDept,
      schoolId: targetSchool,
      labId: labId || null,
      subjectId: subjectId || null,
      requesterRole: req.user.role
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'FACULTY_NAVIGATOR_ERROR',
      message: err.message
    });
  }
});

// Pre-flight collision validation endpoint for interactive UI feedback
router.post('/validate-slot', requireAuth, requireRole(['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR']), async (req, res) => {
  try {
    const validation = await validateSlotConflict(req.body, req.body.exclude_slot_id || null);
    res.json({
      success: true,
      data: validation
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'VALIDATION_ERROR',
      message: err.message
    });
  }
});

// POST /api/v1/timetables/subjects — Create or update an institutional subject
router.post('/subjects', requireAuth, requireRole(['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR']), async (req, res) => {
  try {
    const { subject_id, department_id, semester_id, subject_code, subject_name, course_type, credits } = req.body;
    if (!department_id || !semester_id || !subject_code || !subject_name) {
      return res.status(400).json({
        success: false,
        error: 'MISSING_FIELDS',
        message: 'department_id, semester_id, subject_code, and subject_name are required.'
      });
    }
    const cleanDept = String(department_id).trim().toUpperCase();
    try {
      await assertDepartmentScope(req.user, cleanDept, 'Forbidden: Subject department is outside your authorized department or school scope.');
    } catch (scopeErr) {
      return res.status(scopeErr.status || 403).json({
        success: false,
        error: req.user.role === 'DEAN' ? 'OUT_OF_SCHOOL' : 'OUT_OF_DEPARTMENT',
        message: scopeErr.message
      });
    }

    const validTypes = ['THEORY', 'LABORATORY', 'PROJECT', 'SEMINAR'];
    const resolvedType = validTypes.includes(String(course_type || 'THEORY').toUpperCase())
      ? String(course_type || 'THEORY').toUpperCase()
      : 'THEORY';
    const cleanCode = String(subject_code).trim().toUpperCase();
    const id = (subject_id && String(subject_id).trim()) || `${department_id}-${cleanCode}` || `SUB-${crypto.randomUUID().substring(0, 8).toUpperCase()}`;

    await db.run(
      `
        INSERT INTO subjects (subject_id, department_id, semester_id, subject_code, subject_name, course_type, credits)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT(subject_id) DO UPDATE SET
          department_id = EXCLUDED.department_id,
          semester_id = EXCLUDED.semester_id,
          subject_code = EXCLUDED.subject_code,
          subject_name = EXCLUDED.subject_name,
          course_type = EXCLUDED.course_type,
          credits = EXCLUDED.credits
      `,
      [id, department_id, semester_id, cleanCode, String(subject_name).trim(), resolvedType, Number.isFinite(Number(credits)) ? Number(credits) : 3]
    );

    const created = await db.get('SELECT * FROM subjects WHERE subject_id = $1', [id]);
    await invalidateAcademicCaches('subjects');
    res.status(201).json({
      success: true,
      message: `Subject "${cleanCode}" saved successfully.`,
      data: created
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'SERVER_ERROR',
      message: err.message
    });
  }
});

router.delete('/subjects/:id', requireAuth, requireRole(['SUPER_ADMIN', 'DEAN', 'DEPT_ADMIN', 'COORDINATOR']), async (req, res) => {
  try {
    const existing = await db.get('SELECT * FROM subjects WHERE subject_id = $1', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'NOT_FOUND', message: 'Subject not found.' });
    }
    try {
      await assertDepartmentScope(req.user, existing.department_id, 'Forbidden: Subject is outside your authorized department or school scope.');
    } catch (scopeErr) {
      return res.status(scopeErr.status || 403).json({
        success: false,
        error: req.user.role === 'DEAN' ? 'OUT_OF_SCHOOL' : 'OUT_OF_DEPARTMENT',
        message: scopeErr.message
      });
    }
    const slotUse = await db.get('SELECT COUNT(*)::int AS cnt FROM timetable_slots WHERE subject_id = $1', [req.params.id]);
    if (Number(slotUse?.cnt || 0) > 0) {
      return res.status(409).json({
        success: false,
        error: 'SUBJECT_IN_USE',
        message: 'Remove timetable slots referencing this subject before deleting it.'
      });
    }
    await db.run('DELETE FROM subjects WHERE subject_id = $1', [req.params.id]);
    await invalidateAcademicCaches('subjects');
    res.json({ success: true, message: `Subject "${existing.subject_code}" removed.`, data: { deleted: true, subject_id: req.params.id } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'SERVER_ERROR', message: err.message });
  }
});

module.exports = router;
