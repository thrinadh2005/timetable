const { db } = require('../config/database');
const { getDeanSchoolScope } = require('./departmentService');
const { getOrSet } = require('./cacheService');

function buildPlaceholders(count, startAt = 1) {
  return Array.from({ length: count }, (_, i) => `$${startAt + i}`).join(', ');
}

async function getRoleSpecificDashboard(user = null, filters = {}, getFreeFacultyForPeriod = null) {
  const day = (filters.dayOfWeek || 'MONDAY').toUpperCase();
  const pIndex = parseInt(filters.periodIndex, 10) || 1;
  const role = user ? (user.role || 'GUEST') : 'GUEST';
  const deptId = (filters.departmentId || (user ? user.departmentId : 'CSE') || 'CSE').toUpperCase();
  const uid = user ? (user.userId || user.pnr || 'ANON') : 'GUEST';
  const cacheKey = `dashboard:${role}:${uid}:${deptId}:${day}:${pIndex}:${filters.semester || ''}:${filters.section || ''}`;
  return getOrSet(cacheKey, 12, () => loadRoleSpecificDashboard(user, filters, getFreeFacultyForPeriod));
}

async function loadRoleSpecificDashboard(user = null, filters = {}, getFreeFacultyForPeriod = null) {
  const day = (filters.dayOfWeek || 'MONDAY').toUpperCase();
  const pIndex = parseInt(filters.periodIndex, 10) || 1;
  const role = user ? (user.role || 'GUEST') : 'GUEST';
  const deptId = (filters.departmentId || (user ? user.departmentId : 'CSE') || 'CSE').toUpperCase();

  const [totalRoomsRow, totalLabsRow, activeSlots, substitutionsToday, labBookingsToday, facBookingsToday] = await Promise.all([
    db.get('SELECT COUNT(*)::int as count FROM rooms'),
    db.get('SELECT COUNT(*)::int as count FROM laboratories'),
    db.all(
      `
        SELECT ts.slot_id, ts.version_id, ts.section_id, ts.day_of_week, ts.start_time, ts.end_time,
               ts.period_index, ts.subject_id, ts.faculty_id, ts.room_id, ts.is_laboratory, ts.lab_id,
               sub.subject_code, sub.subject_name, sub.course_type,
               sec.section_name, sec.semester_id, sec.department_id as sec_dept,
               sem.semester_number,
               st.full_name as faculty_name, st.designation as faculty_designation,
               r.room_number,
               l.name as lab_name
        FROM timetable_slots ts
        JOIN subjects sub ON ts.subject_id = sub.subject_id
        JOIN sections sec ON ts.section_id = sec.section_id
        JOIN semesters sem ON sec.semester_id = sem.semester_id
        JOIN staff st ON ts.faculty_id = st.staff_id
        JOIN rooms r ON ts.room_id = r.room_id
        LEFT JOIN laboratories l ON ts.lab_id = l.lab_id
        JOIN timetable_versions tv ON ts.version_id = tv.version_id
        WHERE ts.day_of_week = $1
          AND ts.period_index = $2
          AND tv.status = 'PUBLISHED'
      `,
      [day, pIndex]
    ),
    db.all(
      `
        SELECT cs.*, orig_st.full_name as original_faculty_name, orig_st.department_id as original_dept,
               subst_st.full_name as substitute_faculty_name, subst_st.designation as substitute_designation,
               ts.room_id, r.room_number, sub.subject_code, sub.subject_name,
               sec.section_name, sem.semester_number
        FROM class_substitutions cs
        JOIN staff orig_st ON cs.original_faculty_id = orig_st.staff_id
        JOIN staff subst_st ON cs.substitute_faculty_id = subst_st.staff_id
        LEFT JOIN timetable_slots ts ON cs.slot_id = ts.slot_id
        LEFT JOIN rooms r ON ts.room_id = r.room_id
        LEFT JOIN subjects sub ON ts.subject_id = sub.subject_id
        LEFT JOIN sections sec ON ts.section_id = sec.section_id
        LEFT JOIN semesters sem ON sec.semester_id = sem.semester_id
        WHERE cs.day_of_week = $1
          AND cs.status = 'APPROVED'
      `,
      [day]
    ),
    db.all(
      `
        SELECT lb.*, l.name as lab_name, l.room_id, r.room_number
        FROM lab_bookings lb
        JOIN laboratories l ON lb.lab_id = l.lab_id
        JOIN rooms r ON l.room_id = r.room_id
        WHERE lb.day_of_week = $1
          AND lb.status IN ('CONFIRMED', 'PENDING')
      `,
      [day]
    ),
    db.all(
      `
        SELECT fb.*, r.room_number, r.room_id
        FROM facility_bookings fb
        LEFT JOIN rooms r ON (fb.facility_id = r.room_id OR fb.facility_id = r.room_number OR fb.facility_id = REPLACE(r.room_id, 'RM-', ''))
        WHERE fb.day_of_week = $1
          AND fb.status IN ('CONFIRMED', 'PENDING')
      `,
      [day]
    )
  ]);

  const totalRooms = totalRoomsRow.count;
  const totalLabs = totalLabsRow.count;

  const substBySlotId = {};
  substitutionsToday.forEach((s) => {
    substBySlotId[s.slot_id] = s;
  });

  const activeFacBookingsPeriod = facBookingsToday.filter((b) => b.period_index === pIndex || !b.period_index);
  const activeLabBookingsPeriod = labBookingsToday.filter((b) => b.period_index === pIndex || !b.period_index);

  const occupiedFacilityIds = new Set([
    ...activeSlots.filter((s) => s.room_id).map((s) => s.room_id),
    ...activeFacBookingsPeriod.map((b) => b.room_id || b.facility_id),
    ...activeLabBookingsPeriod.map((b) => b.room_id || b.lab_id)
  ]);

  const result = {
    role,
    dayOfWeek: day,
    periodIndex: pIndex,
    user: user ? {
      userId: user.userId,
      pnr: user.pnr,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      departmentId: user.departmentId
    } : null,
    campusMetrics: {
      totalFacilities: totalRooms,
      totalLaboratories: totalLabs,
      occupiedFacilitiesCount: occupiedFacilityIds.size,
      availableFacilitiesCount: Math.max(0, totalRooms - occupiedFacilityIds.size),
      activeSubstitutionsCount: substitutionsToday.length,
      activeLabBookingsCount: labBookingsToday.length + facBookingsToday.length
    }
  };

  if (role === 'SUPER_ADMIN') {
    const auditLogs = await db.all('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 8');
    const deptUsage = {};
    activeSlots.forEach((s) => {
      const d = s.sec_dept || 'OTHER';
      deptUsage[d] = (deptUsage[d] || 0) + 1;
    });

    result.superAdminData = {
      activeSessions: activeSlots.map((s) => ({
        ...s,
        substitution: substBySlotId[s.slot_id] || null
      })),
      substitutionsToday,
      labBookingsToday,
      deptUsage,
      recentAuditLogs: auditLogs
    };
  } else if (role === 'DEAN') {
    const scope = await getDeanSchoolScope(user.userId);
    const schoolId = scope ? scope.schoolId : null;
    const schoolDeptIds = scope ? scope.departmentIds : [];
    const phs = buildPlaceholders(schoolDeptIds.length);

    const school = schoolId
      ? await db.get('SELECT school_id, name, dean_name, dean_email FROM schools WHERE school_id = $1', [schoolId])
      : null;

    const schoolSlots = schoolDeptIds.length
      ? activeSlots.filter((s) => schoolDeptIds.includes(s.sec_dept))
      : [];

    const [deptRows, secAgg, facAgg, labAgg] = schoolDeptIds.length
      ? await Promise.all([
          db.all(`SELECT department_id, name FROM departments WHERE department_id IN (${phs})`, schoolDeptIds),
          db.all(`SELECT department_id, COUNT(*)::int as c FROM sections WHERE department_id IN (${phs}) GROUP BY department_id`, schoolDeptIds),
          db.all(`SELECT department_id, COUNT(*)::int as c FROM staff WHERE department_id IN (${phs}) AND category = 'TEACHING' GROUP BY department_id`, schoolDeptIds),
          db.all(`SELECT department_id, COUNT(*)::int as c FROM laboratories WHERE department_id IN (${phs}) GROUP BY department_id`, schoolDeptIds)
        ])
      : [[], [], [], []];

    const deptNameMap = new Map(deptRows.map((r) => [r.department_id, r.name]));
    const secCountMap = new Map(secAgg.map((r) => [r.department_id, r.c]));
    const facCountMap = new Map(facAgg.map((r) => [r.department_id, r.c]));
    const labCountMap = new Map(labAgg.map((r) => [r.department_id, r.c]));

    const departmentBreakdown = schoolDeptIds.map((dId) => ({
      departmentId: dId,
      departmentName: deptNameMap.get(dId) || dId,
      sectionsCount: secCountMap.get(dId) || 0,
      facultyCount: facCountMap.get(dId) || 0,
      laboratoriesCount: labCountMap.get(dId) || 0,
      activeSlotsNow: schoolSlots.filter((s) => s.sec_dept === dId).length
    }));

    const [substRow, labRow, fbRow] = schoolDeptIds.length
      ? await Promise.all([
          db.get(
            `
              SELECT COUNT(*)::int as c FROM class_substitutions cs
              JOIN timetable_slots ts ON cs.slot_id = ts.slot_id
              JOIN sections sec ON ts.section_id = sec.section_id
              WHERE cs.status = 'PENDING' AND sec.department_id IN (${phs})
            `,
            schoolDeptIds
          ),
          db.get(
            `
              SELECT COUNT(*)::int as c FROM lab_bookings lb
              JOIN laboratories l ON lb.lab_id = l.lab_id
              WHERE lb.status = 'PENDING' AND l.department_id IN (${phs})
            `,
            schoolDeptIds
          ),
          db.get(
            `
              SELECT COUNT(*)::int as c FROM user_feedback
              WHERE status = 'PENDING' AND department_id IN (${phs})
            `,
            schoolDeptIds
          )
        ])
      : [{ c: 0 }, { c: 0 }, { c: 0 }];

    result.deanData = {
      school,
      departmentIds: schoolDeptIds,
      departmentBreakdown,
      activeSessions: schoolSlots.map((s) => ({
        ...s,
        substitution: substBySlotId[s.slot_id] || null
      })),
      pendingApprovals: {
        substitutions: substRow.c,
        labBookings: labRow.c,
        feedback: fbRow.c,
        total: substRow.c + labRow.c + fbRow.c
      }
    };
  } else if (role === 'DEPT_ADMIN' || role === 'COORDINATOR') {
    const freeFacPromise = typeof getFreeFacultyForPeriod === 'function'
      ? getFreeFacultyForPeriod(day, pIndex, null, deptId)
      : Promise.resolve({ availableFacultyCount: 0, availableFaculty: [] });

    const [deptSections, deptLabs, freeFac] = await Promise.all([
      db.all(
        `
          SELECT sec.section_id, sec.section_name, sec.semester_id, sec.default_room_id, sem.semester_number,
                 COALESCE(dr.room_number, r.room_number) as room_number,
                 COALESCE(dr.room_id, r.room_id) as room_id
          FROM sections sec
          JOIN semesters sem ON sec.semester_id = sem.semester_id
          LEFT JOIN rooms dr ON sec.default_room_id = dr.room_id
          LEFT JOIN rooms r ON r.room_id = (
            SELECT room_id FROM timetable_slots ts 
            JOIN timetable_versions tv ON ts.version_id = tv.version_id
            WHERE ts.section_id = sec.section_id AND tv.status = 'PUBLISHED' LIMIT 1
          )
          WHERE sec.department_id = $1
            AND sec.semester_id IN ('SEM_3', 'SEM_5')
          ORDER BY sem.semester_number, sec.section_name
        `,
        [deptId]
      ),
      db.all(
        `
          SELECT l.lab_id, l.name, l.room_id, l.capacity, l.equipment_details,
                 r.room_number,
                 s.full_name as incharge_name, s.designation as incharge_designation
          FROM laboratories l
          JOIN rooms r ON l.room_id = r.room_id
          LEFT JOIN staff s ON l.staff_incharge_id = s.staff_id
          WHERE l.department_id = $1
        `,
        [deptId]
      ),
      freeFacPromise
    ]);

    const sectionLiveStatus = deptSections.map((sec) => {
      const activeSlot = activeSlots.find((s) => s.section_id === sec.section_id);
      const sub = activeSlot ? substBySlotId[activeSlot.slot_id] : null;
      return {
        sectionId: sec.section_id,
        sectionName: sec.section_name,
        semesterNumber: sec.semester_number,
        defaultRoom: sec.room_number || 'Unassigned',
        defaultRoomId: sec.default_room_id || sec.room_id || null,
        currentSession: activeSlot ? {
          slotId: activeSlot.slot_id,
          subjectCode: activeSlot.subject_code,
          subjectName: activeSlot.subject_name,
          courseType: activeSlot.course_type,
          roomNumber: activeSlot.room_number,
          facultyId: activeSlot.faculty_id,
          facultyName: activeSlot.faculty_name,
          isSubstituted: !!sub,
          substituteFacultyName: sub ? sub.substitute_faculty_name : null,
          substitutionReason: sub ? sub.reason : null,
          isLab: activeSlot.is_laboratory === 1,
          labName: activeSlot.lab_name
        } : null
      };
    });

    const labLiveStatus = deptLabs.map((lab) => {
      const activeLabSlot = activeSlots.find((s) => s.lab_id === lab.lab_id || s.room_id === lab.room_id);
      const booking =
        labBookingsToday.find((b) => (b.lab_id === lab.lab_id || b.room_id === lab.room_id) && (b.period_index === pIndex || !b.period_index)) ||
        facBookingsToday.find((b) => (b.facility_id === lab.lab_id || b.facility_id === lab.room_id || b.room_id === lab.room_id) && (b.period_index === pIndex || !b.period_index));
      let status = 'AVAILABLE';
      if (activeLabSlot) status = 'OCCUPIED';
      else if (booking) status = 'EVENT';

      return {
        ...lab,
        status,
        activeSession: activeLabSlot ? {
          subjectCode: activeLabSlot.subject_code,
          subjectName: activeLabSlot.subject_name,
          cohortLabel: `${activeLabSlot.sec_dept} Sem ${activeLabSlot.semester_number} Sec ${activeLabSlot.section_name}`,
          facultyName: activeLabSlot.faculty_name
        } : null,
        activeBooking: booking ? {
          title: booking.title,
          coordinatorName: booking.coordinator_name
        } : null
      };
    });

    result.deptAdminData = {
      departmentId: deptId,
      sectionLiveStatus,
      labLiveStatus,
      freeFacultyCount: freeFac.availableFacultyCount,
      substitutionsToday: substitutionsToday.filter((s) => s.original_dept === deptId),
      availableFacultyList: freeFac.availableFaculty.slice(0, 10)
    };
  } else if (role === 'TEACHING_STAFF') {
    const pnr = user ? (user.pnr || user.pnrno || '') : '';
    const staff = await db.get('SELECT * FROM staff WHERE staff_id = $1 OR official_email = $2', [pnr, user ? user.email : '']);
    const staffId = staff ? staff.staff_id : pnr;

    const myDaySlots = await db.all(
      `
        SELECT ts.slot_id, ts.period_index, ts.start_time, ts.end_time,
               sub.subject_code, sub.subject_name, sub.course_type,
               sec.section_name, sec.department_id as sec_dept,
               sem.semester_number,
               r.room_number, r.room_id,
               ts.is_laboratory,
               l.name as lab_name
        FROM timetable_slots ts
        JOIN subjects sub ON ts.subject_id = sub.subject_id
        JOIN sections sec ON ts.section_id = sec.section_id
        JOIN semesters sem ON sec.semester_id = sem.semester_id
        JOIN rooms r ON ts.room_id = r.room_id
        LEFT JOIN laboratories l ON ts.lab_id = l.lab_id
        JOIN timetable_versions tv ON ts.version_id = tv.version_id
        WHERE ts.faculty_id = $1
          AND ts.day_of_week = $2
          AND tv.status = 'PUBLISHED'
        ORDER BY ts.period_index ASC
      `,
      [staffId, day]
    );

    const ongoingSlot = myDaySlots.find((s) => s.period_index === pIndex);
    const nextSlot = myDaySlots.find((s) => s.period_index > pIndex);

    result.facultyData = {
      staffProfile: staff,
      todaySlots: myDaySlots,
      currentClass: ongoingSlot || null,
      nextClass: nextSlot || null,
      substituteDutiesAssignedToMe: substitutionsToday.filter((s) => s.substitute_faculty_id === staffId),
      myLeaveSubstitutions: substitutionsToday.filter((s) => s.original_faculty_id === staffId),
      totalPeriodsToday: myDaySlots.length
    };
  } else if (role === 'NON_TEACHING_STAFF') {
    const pnr = user ? (user.pnr || user.pnrno || '') : '';
    const staff = await db.get('SELECT * FROM staff WHERE staff_id = $1 OR official_email = $2', [pnr, user ? user.email : '']);
    const staffId = staff ? staff.staff_id : pnr;

    const myLabs = (await db.all(
      `
        SELECT l.*, r.room_number, r.capacity as room_cap,
               st_p.full_name as primary_incharge_name,
               st_a.full_name as assistant_incharge_name,
               CASE WHEN l.staff_incharge_id = $1 THEN 'PRIMARY_INCHARGE' ELSE 'ASSISTANT_INCHARGE' END as user_incharge_role
        FROM laboratories l
        JOIN rooms r ON l.room_id = r.room_id
        LEFT JOIN staff st_p ON l.staff_incharge_id = st_p.staff_id
        LEFT JOIN staff st_a ON l.assistant_incharge_id = st_a.staff_id
        WHERE l.staff_incharge_id = $1 OR l.assistant_incharge_id = $1
      `,
      [staffId]
    )) || [];

    const assignedLabsWithSchedule = await Promise.all(
      myLabs.map(async (lab) => {
        const labDaySlots = await db.all(
          `
            SELECT ts.slot_id, ts.period_index, ts.start_time, ts.end_time,
                   sub.subject_code, sub.subject_name,
                   sec.section_name, sec.department_id as sec_dept,
                   sem.semester_number,
                   st.full_name as faculty_name,
                   r.room_number
            FROM timetable_slots ts
            JOIN subjects sub ON ts.subject_id = sub.subject_id
            JOIN sections sec ON ts.section_id = sec.section_id
            JOIN semesters sem ON sec.semester_id = sem.semester_id
            JOIN staff st ON ts.faculty_id = st.staff_id
            JOIN rooms r ON ts.room_id = r.room_id
            JOIN timetable_versions tv ON ts.version_id = tv.version_id
            WHERE (ts.lab_id = $1 OR ts.room_id = $2)
              AND ts.day_of_week = $3
              AND tv.status = 'PUBLISHED'
            ORDER BY ts.period_index ASC
          `,
          [lab.lab_id, lab.room_id, day]
        );

        const activeSlot = labDaySlots.find((s) => s.period_index === pIndex);
        const booking =
          labBookingsToday.find((b) => (b.lab_id === lab.lab_id || b.room_id === lab.room_id) && (b.period_index === pIndex || !b.period_index)) ||
          facBookingsToday.find((b) => (b.facility_id === lab.lab_id || b.facility_id === lab.room_id || b.room_id === lab.room_id) && (b.period_index === pIndex || !b.period_index));

        let liveStatus = 'AVAILABLE';
        if (activeSlot) liveStatus = 'OCCUPIED';
        else if (booking) liveStatus = 'EVENT';

        return {
          ...lab,
          liveStatus,
          activeSession: activeSlot || null,
          activeBooking: booking || null,
          todaySchedule: labDaySlots,
          upcomingBookings: labBookingsToday.filter((b) => b.lab_id === lab.lab_id)
        };
      })
    );

    result.labStaffData = {
      staffProfile: staff,
      assignedLaboratories: assignedLabsWithSchedule
    };
  } else if (role === 'STUDENT') {
    let sectionId = (user && user.sectionId) || filters.sectionId || null;

    if (!sectionId && user && user.userId) {
      const assignment = await db.get('SELECT section_id FROM user_section_assignments WHERE user_id = $1', [user.userId]);
      if (assignment) sectionId = assignment.section_id;
    }

    const secInfo = sectionId
      ? await db.get(
          `
            SELECT sec.*, sem.semester_number, sem.year_id, dept.name as department_name,
                   COALESCE(dr.room_number, (SELECT r.room_number FROM timetable_slots ts JOIN rooms r ON ts.room_id = r.room_id WHERE ts.section_id = sec.section_id AND ts.is_laboratory = 0 LIMIT 1)) as room_number,
                   COALESCE(dr.room_id, (SELECT ts.room_id FROM timetable_slots ts WHERE ts.section_id = sec.section_id AND ts.is_laboratory = 0 LIMIT 1)) as room_id
            FROM sections sec
            JOIN semesters sem ON sec.semester_id = sem.semester_id
            JOIN departments dept ON sec.department_id = dept.department_id
            LEFT JOIN rooms dr ON sec.default_room_id = dr.room_id
            WHERE sec.section_id = $1
          `,
          [sectionId]
        )
      : null;

    const secDaySlots = sectionId
      ? await db.all(
          `
            SELECT ts.slot_id, ts.period_index, ts.start_time, ts.end_time,
                   sub.subject_code, sub.subject_name, sub.course_type,
                   st.full_name as faculty_name, st.designation as faculty_designation,
                   r.room_number, ts.is_laboratory,
                   l.name as lab_name
            FROM timetable_slots ts
            JOIN subjects sub ON ts.subject_id = sub.subject_id
            JOIN staff st ON ts.faculty_id = st.staff_id
            JOIN rooms r ON ts.room_id = r.room_id
            LEFT JOIN laboratories l ON ts.lab_id = l.lab_id
            JOIN timetable_versions tv ON ts.version_id = tv.version_id
            WHERE ts.section_id = $1
              AND ts.day_of_week = $2
              AND tv.status = 'PUBLISHED'
            ORDER BY ts.period_index ASC
          `,
          [sectionId, day]
        )
      : [];

    secDaySlots.forEach((slot) => {
      if (substBySlotId[slot.slot_id]) {
        const sub = substBySlotId[slot.slot_id];
        slot.isSubstituted = true;
        slot.substituteFacultyName = sub.substitute_faculty_name;
        slot.substitutionReason = sub.reason;
      } else {
        slot.isSubstituted = false;
      }
    });

    const ongoingSlot = secDaySlots.find((s) => s.period_index === pIndex);
    const nextSlot = secDaySlots.find((s) => s.period_index > pIndex);

    if (ongoingSlot) {
      ongoingSlot.location = ongoingSlot.is_laboratory && ongoingSlot.lab_name
        ? `${ongoingSlot.lab_name} (${ongoingSlot.room_number})`
        : `Room ${ongoingSlot.room_number}`;
      ongoingSlot.time_range = `${ongoingSlot.start_time} - ${ongoingSlot.end_time}`;
    }

    if (nextSlot) {
      nextSlot.location = nextSlot.is_laboratory && nextSlot.lab_name
        ? `${nextSlot.lab_name} (${nextSlot.room_number})`
        : `Room ${nextSlot.room_number}`;
      nextSlot.time_range = `${nextSlot.start_time} - ${nextSlot.end_time}`;
    }

    const busyLabs = [...new Set([
      ...activeSlots.filter((s) => s.lab_id).map((s) => s.lab_id),
      ...labBookingsToday.filter((b) => b.period_index === pIndex || !b.period_index).map((b) => b.lab_id),
      ...facBookingsToday.filter((b) => (b.period_index === pIndex || !b.period_index) && (b.facility_type === 'LABORATORY')).map((b) => b.facility_id)
    ])];
    const busyRooms = [...new Set([
      ...activeSlots.filter((s) => s.room_id).map((s) => s.room_id),
      ...activeFacBookingsPeriod.map((b) => b.room_id || b.facility_id),
      ...activeFacBookingsPeriod.filter((b) => b.facility_id && !b.facility_id.startsWith('RM-')).map((b) => `RM-${b.facility_id}`),
      ...activeLabBookingsPeriod.filter((b) => b.room_id).map((b) => b.room_id)
    ])];

    let freeLabsSql = `
      SELECT l.lab_id, l.name, l.room_id, l.capacity, r.room_number, l.equipment_details
      FROM laboratories l
      JOIN rooms r ON l.room_id = r.room_id
    `;
    if (busyLabs.length > 0) {
      freeLabsSql += ` WHERE l.lab_id NOT IN (${buildPlaceholders(busyLabs.length)})`;
    }
    freeLabsSql += ' LIMIT 6';

    let freeRoomsSql = `
      SELECT r.room_id, r.room_number, r.capacity, r.facilities_description
      FROM rooms r
      WHERE r.room_type = 'CLASSROOM'
    `;
    if (busyRooms.length > 0) {
      freeRoomsSql += ` AND r.room_id NOT IN (${buildPlaceholders(busyRooms.length)})`;
    }
    freeRoomsSql += ' LIMIT 6';

    const [freeLabs, freeRooms, recentEvents] = await Promise.all([
      db.all(freeLabsSql, busyLabs),
      db.all(freeRoomsSql, busyRooms),
      db.all(
        `
          SELECT fb.*, r.room_number
          FROM facility_bookings fb
          LEFT JOIN rooms r ON fb.facility_id = r.room_id
          WHERE fb.status IN ('CONFIRMED', 'PENDING')
          ORDER BY fb.booking_date ASC, fb.period_index ASC
          LIMIT 6
        `
      ).catch(() => [])
    ]);

    result.studentData = {
      section: secInfo || null,
      sectionAssigned: Boolean(secInfo),
      todaySchedule: secDaySlots,
      currentClass: ongoingSlot || null,
      nextClass: nextSlot || null,
      freeLabsForPractice: freeLabs,
      freeClassrooms: freeRooms,
      emptyClassroomsCount: freeRooms.length,
      emptyLabsCount: freeLabs.length,
      recentPlannedEvents: recentEvents
    };
  } else {
    result.guestData = {
      activeSessionsCount: activeSlots.length,
      availableRoomsCount: Math.max(0, totalRooms - activeSlots.length)
    };
  }

  return result;
}

module.exports = {
  getRoleSpecificDashboard
};
