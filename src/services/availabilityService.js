const crypto = require('crypto');
const { db } = require('../config/database');
const { getDeanSchoolScope, assertDepartmentScope } = require('./departmentService');
const { resolveBookingDepartmentId } = require('./labBookingService');
const laboratoryService = require('./laboratoryService');
const { broadcast } = require('./notificationStream');
const { getOrSet, invalidateAcademicCaches } = require('./cacheService');

const INSTITUTIONAL_PERIODS = [
  { index: 1, start: '09:00', end: '10:00' },
  { index: 2, start: '10:00', end: '11:00' },
  { index: 3, start: '11:10', end: '12:10' },
  { index: 4, start: '12:10', end: '13:10' },
  { index: 5, start: '14:00', end: '15:00' },
  { index: 6, start: '15:00', end: '16:00' },
  { index: 7, start: '16:00', end: '17:00' }
];

function getInstitutionalDayOfWeek() {
  const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const day = days[new Date().getDay()];
  return (day === 'SUNDAY' || day === 'SATURDAY') ? 'MONDAY' : day;
}

function getCurrentPeriodIndex() {
  const now = new Date();
  const totalMinutes = now.getHours() * 60 + now.getMinutes();
  for (const p of INSTITUTIONAL_PERIODS) {
    const [sh, sm] = p.start.split(':').map(Number);
    const [eh, em] = p.end.split(':').map(Number);
    if (totalMinutes >= sh * 60 + sm && totalMinutes < eh * 60 + em) return p.index;
  }
  return 1;
}

function buildPlaceholders(count, startAt = 1) {
  return Array.from({ length: count }, (_, i) => `$${startAt + i}`).join(', ');
}

async function getFacilityAvailability(filters = {}) {
  const key = `availability:overview:${JSON.stringify({
    sem: filters.semesterId || 'ALL',
    d: filters.dayOfWeek || 'MONDAY',
    dt: filters.bookingDate || '',
    p: filters.periodIndex || 1,
    dur: filters.duration || 1,
    ft: filters.facilityType || 'ALL',
    dept: filters.departmentId || 'ALL',
    sch: filters.schoolId || 'ALL',
    st: filters.statusFilter || 'ALL',
    q: filters.searchQuery || '',
    eq: filters.equipmentQuery || '',
    cap: filters.minCapacity || 0
  })}`;
  return getOrSet(key, 15, () => loadFacilityAvailability(filters));
}

async function loadFacilityAvailability(filters = {}) {
  const {
    semesterId = 'ALL',
    dayOfWeek = 'MONDAY',
    bookingDate = null,
    periodIndex = 1,
    duration = 1,
    facilityType = 'ALL',
    departmentId = 'ALL',
    schoolId = 'ALL',
    statusFilter = 'ALL',
    searchQuery = '',
    equipmentQuery = '',
    minCapacity = 0
  } = filters;

  const pIndex = parseInt(periodIndex, 10) || 1;
  const dur = Math.max(1, Math.min(7 - pIndex + 1, parseInt(duration, 10) || 1));
  const targetPeriods = Array.from({ length: dur }, (_, i) => pIndex + i);
  const cleanDate = bookingDate && String(bookingDate).trim() ? String(bookingDate).trim() : null;

  // 1. Fetch all rooms
  let roomsQuery = `
    SELECT r.room_id, r.department_id, r.room_number, r.room_type, r.capacity, r.facilities_description
    FROM rooms r
    WHERE 1=1
  `;
  const roomParams = [];

  if (departmentId && departmentId !== 'ALL') {
    roomParams.push(departmentId);
    roomsQuery += ` AND r.department_id = $${roomParams.length}`;
  }

  if (schoolId && schoolId !== 'ALL') {
    roomParams.push(schoolId.toUpperCase());
    roomsQuery += ` AND r.department_id IN (SELECT department_id FROM departments WHERE school_id = $${roomParams.length})`;
  }

  if (facilityType && facilityType !== 'ALL') {
    roomParams.push(facilityType.toUpperCase());
    roomsQuery += ` AND r.room_type = $${roomParams.length}`;
  }

  // 2. Query timetable slots scheduled for the given day and target periods
  const periodPh = buildPlaceholders(targetPeriods.length, 2);
  let slotQuery = `
    SELECT ts.slot_id, ts.version_id, ts.section_id, ts.day_of_week, ts.start_time, ts.end_time,
           ts.period_index, ts.subject_id, ts.faculty_id, ts.room_id, ts.is_laboratory, ts.lab_id,
           sub.subject_code, sub.subject_name, sub.course_type,
           sec.section_name, sec.semester_id, sec.department_id as sec_dept,
           sem.semester_number,
           st.full_name as faculty_name, st.designation as faculty_designation,
           st.photo_url as faculty_photo
    FROM timetable_slots ts
    JOIN subjects sub ON ts.subject_id = sub.subject_id
    JOIN sections sec ON ts.section_id = sec.section_id
    JOIN semesters sem ON sec.semester_id = sem.semester_id
    JOIN staff st ON ts.faculty_id = st.staff_id
    JOIN timetable_versions tv ON ts.version_id = tv.version_id
    WHERE ts.day_of_week = $1
      AND ts.period_index IN (${periodPh})
      AND tv.status = 'PUBLISHED'
      AND ts.version_id = (
        SELECT tv2.version_id
        FROM timetable_versions tv2
        WHERE tv2.department_id = tv.department_id
          AND tv2.status = 'PUBLISHED'
        ORDER BY tv2.published_at DESC NULLS LAST, tv2.version_number DESC
        LIMIT 1
      )
  `;
  const slotParams = [dayOfWeek, ...targetPeriods];

  if (semesterId && semesterId !== 'ALL') {
    slotParams.push(semesterId);
    slotQuery += ` AND sec.semester_id = $${slotParams.length}`;
  }

  const lbParams = [dayOfWeek, ...targetPeriods];
  let lbDateClause = '';
  if (cleanDate) {
    lbParams.push(cleanDate);
    lbDateClause = ` AND (lb.booking_date = $${lbParams.length} OR lb.booking_date IS NULL OR lb.booking_date = '')`;
  }
  const fbParams = [dayOfWeek, ...targetPeriods];
  let fbDateClause = '';
  if (cleanDate) {
    fbParams.push(cleanDate);
    fbDateClause = ` AND (fb.booking_date = $${fbParams.length} OR fb.booking_date IS NULL OR fb.booking_date = '')`;
  }

  const [allRooms, allLabs, activeSlots, activeSubstitutions, labBookings, facBookings, maintenanceIncidents, assignedSectionRows] = await Promise.all([
    db.all(roomsQuery, roomParams),
    db.all(`
      SELECT l.lab_id, l.department_id, l.name as lab_name, l.room_id, r.room_number, l.staff_incharge_id,
             l.assistant_incharge_id, l.equipment_details, l.capacity,
             s1.full_name as incharge_name, s1.designation as incharge_designation,
             s1.official_email as incharge_email, s1.photo_url as incharge_photo,
             s2.full_name as co_incharge_name, s2.designation as co_incharge_designation,
             s2.official_email as co_incharge_email
      FROM laboratories l
      LEFT JOIN rooms r ON l.room_id = r.room_id
      LEFT JOIN staff s1 ON l.staff_incharge_id = s1.staff_id
      LEFT JOIN staff s2 ON l.assistant_incharge_id = s2.staff_id
    `),
    db.all(slotQuery, slotParams),
    db.all(
      `
        SELECT cs.substitution_id, cs.slot_id, cs.original_faculty_id, cs.substitute_faculty_id,
               cs.leave_date, cs.reason, cs.status, cs.assigned_by_name,
               subst_st.full_name as substitute_faculty_name,
               subst_st.designation as substitute_faculty_designation,
               subst_st.photo_url as substitute_faculty_photo,
               orig_st.full_name as original_faculty_name
        FROM class_substitutions cs
        JOIN staff subst_st ON cs.substitute_faculty_id = subst_st.staff_id
        JOIN staff orig_st ON cs.original_faculty_id = orig_st.staff_id
        WHERE cs.day_of_week = $1
          AND cs.period_index IN (${periodPh})
          AND cs.status = 'APPROVED'
      `,
      [dayOfWeek, ...targetPeriods]
    ),
    db.all(
      `
        SELECT lb.booking_id, lb.lab_id, lb.title, lb.description, lb.booking_date,
               lb.day_of_week, lb.period_index, lb.start_time, lb.end_time,
               lb.coordinator_name, lb.booked_by_user_id, lb.status
        FROM lab_bookings lb
        WHERE lb.day_of_week = $1
          AND (lb.period_index IN (${periodPh}) OR lb.period_index IS NULL)
          AND lb.status IN ('CONFIRMED', 'PENDING')${lbDateClause}
      `,
      lbParams
    ),
    db.all(
      `
        SELECT fb.*
        FROM facility_bookings fb
        WHERE fb.day_of_week = $1
          AND (fb.period_index IN (${periodPh}) OR fb.period_index IS NULL)
          AND fb.status IN ('CONFIRMED', 'PENDING')${fbDateClause}
      `,
      fbParams
    ).catch(() => []),
    db.all(
      `
        SELECT lab_id, severity, equipment_affected, description, status
        FROM lab_incidents
        WHERE status IN ('REPORTED', 'UNDER_INVESTIGATION')
          AND severity IN ('CRITICAL', 'HIGH')
      `
    ).catch(() => []),
    db.all(
      `
        SELECT sec.section_id, sec.department_id, sec.semester_id, sem.semester_number, sec.section_name, sec.default_room_id
        FROM sections sec
        LEFT JOIN semesters sem ON sec.semester_id = sem.semester_id
        WHERE sec.default_room_id IS NOT NULL
        ORDER BY sem.semester_number ASC, sec.department_id ASC, sec.section_name ASC
      `
    ).catch(() => [])
  ]);

  const labByRoomId = {};
  const labById = {};
  allLabs.forEach((lab) => {
    labByRoomId[lab.room_id] = lab;
    labById[lab.lab_id] = lab;
  });

  // 3b. Detect adjacent continuous slots for 2-period practical laboratory sessions
  try {
    const adjSlots = await db.all(
      `
        SELECT ts.slot_id, ts.period_index, ts.start_time, ts.end_time, ts.section_id, ts.subject_id,
               ts.lab_id, ts.room_id, sub.subject_code, sub.subject_name
        FROM timetable_slots ts
        JOIN subjects sub ON ts.subject_id = sub.subject_id
        JOIN timetable_versions tv ON ts.version_id = tv.version_id
        WHERE ts.day_of_week = $1
          AND ts.period_index IN ($2, $3)
          AND ts.is_laboratory = 1
          AND tv.status = 'PUBLISHED'
      `,
      [dayOfWeek, pIndex - 1, pIndex + dur]
    );

    activeSlots.forEach((slot) => {
      if (slot.is_laboratory) {
        const nextAdj = adjSlots.find((a) =>
          a.period_index === slot.period_index + 1 &&
          ((a.lab_id && slot.lab_id && a.lab_id === slot.lab_id) ||
            (a.room_id && slot.room_id && a.room_id === slot.room_id) ||
            (a.section_id === slot.section_id && a.subject_id === slot.subject_id))
        );
        const prevAdj = adjSlots.find((a) =>
          a.period_index === slot.period_index - 1 &&
          ((a.lab_id && slot.lab_id && a.lab_id === slot.lab_id) ||
            (a.room_id && slot.room_id && a.room_id === slot.room_id) ||
            (a.section_id === slot.section_id && a.subject_id === slot.subject_id))
        );

        if (nextAdj) {
          slot.is_continuous = true;
          slot.continuous_part = 1;
          slot.continuous_total = 2;
          slot.continuous_span = `P${slot.period_index} - P${slot.period_index + 1}`;
          slot.continuous_start_time = slot.start_time;
          slot.continuous_end_time = nextAdj.end_time;
          slot.continuous_label = `2-Period Continuous Lab (P${slot.period_index} - P${slot.period_index + 1})`;
        } else if (prevAdj) {
          slot.is_continuous = true;
          slot.continuous_part = 2;
          slot.continuous_total = 2;
          slot.continuous_span = `P${slot.period_index - 1} - P${slot.period_index}`;
          slot.continuous_start_time = prevAdj.start_time;
          slot.continuous_end_time = slot.end_time;
          slot.continuous_label = '2-Period Continuous Lab (Part 2 of 2)';
        } else {
          slot.is_continuous = false;
        }
      }
    });
  } catch (e) {}

  const substBySlotId = {};
  activeSubstitutions.forEach((sub) => {
    substBySlotId[sub.slot_id] = sub;
  });

  const maintenanceByLabId = {};
  (maintenanceIncidents || []).forEach((inc) => {
    if (inc.lab_id && !maintenanceByLabId[inc.lab_id]) {
      maintenanceByLabId[inc.lab_id] = inc;
    }
  });

  const sectionsByRoomId = {};
  (assignedSectionRows || []).forEach((sec) => {
    if (sec.default_room_id) {
      if (!sectionsByRoomId[sec.default_room_id]) sectionsByRoomId[sec.default_room_id] = [];
      sectionsByRoomId[sec.default_room_id].push({
        section_id: sec.section_id,
        department_id: sec.department_id,
        semester_id: sec.semester_id,
        semester_number: sec.semester_number,
        section_name: sec.section_name
      });
    }
  });

  // Prioritize CONFIRMED bookings over PENDING requests when indexing bookings
  const bookingByLabId = {};
  const pendingCountByLab = {};
  const sortBookings = (arr) => [...arr].sort((a, b) => (a.status === 'CONFIRMED' ? -1 : b.status === 'CONFIRMED' ? 1 : 0));
  sortBookings(labBookings).forEach((b) => {
    if (b.lab_id) {
      if (b.status === 'PENDING') {
        pendingCountByLab[b.lab_id] = (pendingCountByLab[b.lab_id] || 0) + 1;
      }
      if (!bookingByLabId[b.lab_id] || b.status === 'CONFIRMED') {
        bookingByLabId[b.lab_id] = b;
        bookingByLabId[b.lab_id.toUpperCase()] = b;
      }
    }
  });

  const bookingByFacilityId = {};
  sortBookings(facBookings).forEach((b) => {
    if (b.facility_id) {
      if (!bookingByFacilityId[b.facility_id] || b.status === 'CONFIRMED') {
        bookingByFacilityId[b.facility_id] = b;
        bookingByFacilityId[b.facility_id.toUpperCase()] = b;
        if (!b.facility_id.startsWith('RM-')) {
          bookingByFacilityId[`RM-${b.facility_id}`] = b;
        }
        if (b.facility_id.startsWith('RM-')) {
          bookingByFacilityId[b.facility_id.replace(/^RM-/, '')] = b;
        }
      }
    }
    if (b.facility_name && (!bookingByFacilityId[b.facility_name] || b.status === 'CONFIRMED')) {
      bookingByFacilityId[b.facility_name] = b;
      bookingByFacilityId[b.facility_name.toUpperCase()] = b;
    }
  });

  const slotsByRoomId = {};
  const slotsByLabId = {};
  activeSlots.forEach((slot) => {
    if (substBySlotId[slot.slot_id]) {
      const sub = substBySlotId[slot.slot_id];
      slot.is_substituted = true;
      slot.substitution_id = sub.substitution_id;
      slot.substitute_faculty_id = sub.substitute_faculty_id;
      slot.substitute_faculty_name = sub.substitute_faculty_name;
      slot.substitute_faculty_designation = sub.substitute_faculty_designation;
      slot.original_faculty_name = sub.original_faculty_name;
      slot.substitution_reason = sub.reason;
    } else {
      slot.is_substituted = false;
    }

    if (slot.room_id) {
      if (!slotsByRoomId[slot.room_id]) slotsByRoomId[slot.room_id] = [];
      slotsByRoomId[slot.room_id].push(slot);
    }
    if (slot.lab_id) {
      if (!slotsByLabId[slot.lab_id]) slotsByLabId[slot.lab_id] = [];
      slotsByLabId[slot.lab_id].push(slot);
    }
  });

  let results = allRooms.map((room) => {
    const labInfo = labByRoomId[room.room_id] || null;
    const roomSlots = slotsByRoomId[room.room_id] || [];
    const labSlots = (labInfo && slotsByLabId[labInfo.lab_id]) || [];
    const matchingSlots = [...roomSlots, ...labSlots];
    const occupiedSlot = matchingSlots.length > 0 ? matchingSlots[0] : null;

    const eventBooking =
      bookingByFacilityId[room.room_id] ||
      bookingByFacilityId[room.room_number] ||
      (room.room_number ? bookingByFacilityId[room.room_number.toUpperCase()] : null) ||
      (labInfo && (
        bookingByFacilityId[labInfo.lab_id] ||
        bookingByFacilityId[labInfo.lab_id.toUpperCase()] ||
        bookingByFacilityId[labInfo.lab_name] ||
        bookingByFacilityId[labInfo.lab_name?.toUpperCase()] ||
        bookingByLabId[labInfo.lab_id] ||
        bookingByLabId[labInfo.lab_id.toUpperCase()]
      )) ||
      null;

    const maintIncident = labInfo ? maintenanceByLabId[labInfo.lab_id] : null;
    let status = 'AVAILABLE';
    if (maintIncident) {
      status = 'UNDER_MAINTENANCE';
    } else if (occupiedSlot) {
      status = 'OCCUPIED';
    } else if (eventBooking) {
      status = eventBooking.status === 'PENDING' ? 'PENDING_APPROVAL' : 'UNAVAILABLE';
    }

    return {
      facility_id: room.room_id,
      facilityId: room.room_id,
      room_id: room.room_id,
      lab_id: labInfo ? labInfo.lab_id : null,
      facility_type: room.room_type,
      type: room.room_type,
      name: labInfo ? labInfo.lab_name : room.room_number,
      room_number: room.room_number,
      department_id: room.department_id,
      capacity: labInfo ? labInfo.capacity : room.capacity,
      equipment_details: labInfo ? labInfo.equipment_details : room.facilities_description,
      assigned_sections: sectionsByRoomId[room.room_id] || [],
      operating_hours: '09:00 AM - 05:00 PM (Mon-Sat)',
      maintenance_reason: maintIncident ? `${maintIncident.severity}: ${maintIncident.equipment_affected || maintIncident.description}` : null,
      pending_requests_count: labInfo ? (pendingCountByLab[labInfo.lab_id] || 0) : 0,
      incharge: labInfo && labInfo.incharge_name ? {
        staff_id: labInfo.staff_incharge_id,
        name: labInfo.incharge_name,
        designation: labInfo.incharge_designation,
        email: labInfo.incharge_email,
        photo_url: labInfo.incharge_photo
      } : null,
      co_incharge: labInfo && labInfo.co_incharge_name ? {
        staff_id: labInfo.assistant_incharge_id,
        name: labInfo.co_incharge_name,
        designation: labInfo.co_incharge_designation,
        email: labInfo.co_incharge_email
      } : null,
      status,
      day_of_week: dayOfWeek,
      period_index: pIndex,
      duration: dur,
      target_periods: targetPeriods,
      continuous_span: dur > 1 ? `P${pIndex} - P${pIndex + dur - 1}` : `P${pIndex}`,
      conflicts_count: matchingSlots.length,
      all_conflicting_slots: matchingSlots.map((s) => ({
        period_index: s.period_index,
        subject_code: s.subject_code,
        subject_name: s.subject_name,
        faculty_name: s.faculty_name,
        cohort_label: `${s.sec_dept} Sem ${s.semester_number} Sec ${s.section_name}`
      })),
      session: occupiedSlot ? {
        slot_id: occupiedSlot.slot_id,
        section_id: occupiedSlot.section_id,
        section_name: occupiedSlot.section_name,
        semester_id: occupiedSlot.semester_id,
        semester_number: occupiedSlot.semester_number,
        cohort_label: `${occupiedSlot.sec_dept} Sem ${occupiedSlot.semester_number} Sec ${occupiedSlot.section_name}`,
        subject_code: occupiedSlot.subject_code,
        subject_name: occupiedSlot.subject_name,
        course_type: occupiedSlot.course_type,
        faculty_id: occupiedSlot.faculty_id,
        faculty_name: occupiedSlot.is_substituted ? occupiedSlot.substitute_faculty_name : occupiedSlot.faculty_name,
        original_faculty_name: occupiedSlot.faculty_name,
        faculty_designation: occupiedSlot.is_substituted ? occupiedSlot.substitute_faculty_designation : occupiedSlot.faculty_designation,
        is_substituted: occupiedSlot.is_substituted,
        substitution_reason: occupiedSlot.substitution_reason || null,
        substitution_id: occupiedSlot.substitution_id || null,
        start_time: occupiedSlot.start_time,
        end_time: occupiedSlot.end_time,
        is_continuous: !!occupiedSlot.is_continuous,
        continuous_span: occupiedSlot.continuous_span || null,
        continuous_part: occupiedSlot.continuous_part || null,
        continuous_total: occupiedSlot.continuous_total || null,
        continuous_start_time: occupiedSlot.continuous_start_time || occupiedSlot.start_time,
        continuous_end_time: occupiedSlot.continuous_end_time || occupiedSlot.end_time,
        continuous_label: occupiedSlot.continuous_label || null
      } : null,
      event: eventBooking ? {
        booking_id: eventBooking.booking_id,
        title: eventBooking.title,
        club_name: eventBooking.club_name || (eventBooking.status === 'PENDING' ? 'Pending HOD Approval' : 'Reserved Session'),
        description: eventBooking.description,
        coordinator_name: eventBooking.coordinator_name,
        coordinator_roll: eventBooking.coordinator_roll || null,
        coordinator_contact: eventBooking.coordinator_contact || null,
        faculty_mentor: eventBooking.faculty_mentor || null,
        expected_attendees: eventBooking.expected_attendees || null,
        booked_by_user_id: eventBooking.booked_by_user_id || null,
        start_time: eventBooking.start_time,
        end_time: eventBooking.end_time,
        status: eventBooking.status,
        is_pending: eventBooking.status === 'PENDING'
      } : null
    };
  });

  if (statusFilter && statusFilter !== 'ALL') {
    const sf = statusFilter.toUpperCase();
    if (sf === 'AVAILABLE' || sf === 'VACANT_ONLY' || sf === 'FREE') {
      results = results.filter((r) => r.status === 'AVAILABLE');
    } else if (sf === 'OCCUPIED') {
      results = results.filter((r) => r.status === 'OCCUPIED');
    } else if (sf === 'PENDING_APPROVAL' || sf === 'PENDING') {
      results = results.filter((r) => r.status === 'PENDING_APPROVAL');
    } else if (sf === 'UNDER_MAINTENANCE' || sf === 'MAINTENANCE') {
      results = results.filter((r) => r.status === 'UNDER_MAINTENANCE');
    } else if (sf === 'UNAVAILABLE' || sf === 'BOOKED') {
      results = results.filter((r) => r.status !== 'AVAILABLE');
    }
  }

  const parsedMinCap = parseInt(minCapacity, 10) || 0;
  if (parsedMinCap > 0) {
    results = results.filter((r) => Number(r.capacity || 0) >= parsedMinCap);
  }

  if (equipmentQuery && equipmentQuery.trim().length > 0) {
    const eq = equipmentQuery.trim().toLowerCase();
    results = results.filter((r) => (r.equipment_details || '').toLowerCase().includes(eq));
  }

  if (searchQuery && searchQuery.trim().length > 0) {
    const q = searchQuery.trim().toLowerCase();
    results = results.filter((r) => {
      const matchName = r.name.toLowerCase().includes(q);
      const matchRoom = r.room_number.toLowerCase().includes(q);
      const matchEquip = (r.equipment_details || '').toLowerCase().includes(q);
      const matchIncharge = r.incharge ? r.incharge.name.toLowerCase().includes(q) : false;
      const matchSubject = r.session ? (r.session.subject_code.toLowerCase().includes(q) || r.session.subject_name.toLowerCase().includes(q)) : false;
      const matchFaculty = r.session ? r.session.faculty_name.toLowerCase().includes(q) : false;
      const matchCohort = r.session ? r.session.cohort_label.toLowerCase().includes(q) : false;
      const matchEvent = r.event ? (
        r.event.title.toLowerCase().includes(q) ||
        (r.event.club_name || '').toLowerCase().includes(q) ||
        r.event.coordinator_name.toLowerCase().includes(q)
      ) : false;
      return matchName || matchRoom || matchEquip || matchIncharge || matchSubject || matchFaculty || matchCohort || matchEvent;
    });
  }

  const total = results.length;
  const availableCount = results.filter((r) => r.status === 'AVAILABLE').length;
  const occupiedCount = results.filter((r) => r.status === 'OCCUPIED').length;
  const pendingApprovalCount = results.filter((r) => r.status === 'PENDING_APPROVAL').length;
  const maintenanceCount = results.filter((r) => r.status === 'UNDER_MAINTENANCE').length;
  const unavailableCount = results.filter((r) => r.status === 'UNAVAILABLE').length;

  return {
    dayOfWeek,
    bookingDate: cleanDate,
    periodIndex: pIndex,
    duration: dur,
    targetPeriods,
    spanLabel: dur > 1 ? `Periods P${pIndex} - P${pIndex + dur - 1}` : `Period P${pIndex}`,
    semesterId,
    counts: {
      total,
      available: availableCount,
      occupied: occupiedCount,
      pendingApproval: pendingApprovalCount,
      underMaintenance: maintenanceCount,
      unavailable: unavailableCount,
      events: unavailableCount + pendingApprovalCount
    },
    facilities: results
  };
}

async function getFacilityWeeklySchedule(facilityId) {
  return getOrSet(`availability:weekly:${String(facilityId || '').trim()}`, 15, () => loadFacilityWeeklySchedule(facilityId));
}

async function loadFacilityWeeklySchedule(facilityId) {
  const [room, lab] = await Promise.all([
    db.get('SELECT * FROM rooms WHERE room_id = $1', [facilityId]),
    db.get(
      `
        SELECT l.*, s.full_name as incharge_name, s.designation as incharge_designation,
               s.official_email as incharge_email
        FROM laboratories l
        LEFT JOIN staff s ON l.staff_incharge_id = s.staff_id
        WHERE l.lab_id = $1 OR l.room_id = $2
      `,
      [facilityId, facilityId]
    )
  ]);

  if (!room && !lab) {
    return null;
  }

  const roomId = room ? room.room_id : lab.room_id;
  const labId = lab ? lab.lab_id : null;

  const slots = await db.all(
    `
      SELECT ts.slot_id, ts.version_id, ts.section_id, ts.subject_id, ts.room_id, ts.lab_id, ts.is_laboratory,
             tv.department_id, ts.day_of_week, ts.period_index, ts.start_time, ts.end_time,
             sub.subject_code, sub.subject_name, sub.course_type,
             sec.section_name, sec.department_id as sec_dept,
             sem.semester_number,
             st.staff_id as faculty_id, st.full_name as faculty_name,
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
      WHERE (ts.room_id = $1 OR ts.lab_id = $2)
        AND tv.status = 'PUBLISHED'
        AND ts.version_id = (
          SELECT tv2.version_id
          FROM timetable_versions tv2
          WHERE tv2.department_id = tv.department_id
            AND tv2.status = 'PUBLISHED'
          ORDER BY tv2.published_at DESC NULLS LAST, tv2.version_number DESC
          LIMIT 1
        )
      ORDER BY ts.day_of_week, ts.period_index
    `,
    [roomId, labId || '']
  );

  const slotIds = slots.map((s) => s.slot_id);
  const substitutions = slotIds.length > 0
    ? await db.all(
        `
          SELECT cs.*, st.full_name as substitute_faculty_name
          FROM class_substitutions cs
          JOIN staff st ON cs.substitute_faculty_id = st.staff_id
          WHERE cs.slot_id IN (${buildPlaceholders(slotIds.length)})
            AND cs.status = 'APPROVED'
        `,
        slotIds
      )
    : [];

  const substMap = {};
  substitutions.forEach((sub) => {
    substMap[sub.slot_id] = sub;
  });

  slots.forEach((slot) => {
    if (substMap[slot.slot_id]) {
      const sub = substMap[slot.slot_id];
      slot.is_substituted = true;
      slot.substitute_faculty_id = sub.substitute_faculty_id;
      slot.substitute_faculty_name = sub.substitute_faculty_name;
      slot.original_faculty_name = slot.faculty_name;
      slot.substitution_reason = sub.reason;
    } else {
      slot.is_substituted = false;
    }
  });

  let bookings = await db.all(
    `
      SELECT * FROM facility_bookings
      WHERE (facility_id = $1 OR facility_id = $2) AND status IN ('CONFIRMED', 'PENDING')
    `,
    [roomId, labId || '']
  ).catch(() => []);

  if (labId) {
    const labBkgs = await db.all(
      "SELECT * FROM lab_bookings WHERE lab_id = $1 AND status IN ('CONFIRMED', 'PENDING')",
      [labId]
    ).catch(() => []);
    bookings = [...bookings, ...labBkgs];
  }

  const days = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const periods = [1, 2, 3, 4, 5, 6, 7];

  const grid = {};
  days.forEach((day) => {
    grid[day] = {};
    periods.forEach((p) => {
      grid[day][p] = {
        period_index: p,
        status: 'AVAILABLE',
        slot: null,
        booking: null
      };
    });
  });

  slots.forEach((slot) => {
    if (grid[slot.day_of_week] && grid[slot.day_of_week][slot.period_index]) {
      grid[slot.day_of_week][slot.period_index] = {
        period_index: slot.period_index,
        status: 'OCCUPIED',
        slot,
        booking: null
      };
    }
  });

  bookings.forEach((b) => {
    if (b.period_index && grid[b.day_of_week] && grid[b.day_of_week][b.period_index]) {
      if (grid[b.day_of_week][b.period_index].status === 'AVAILABLE') {
        grid[b.day_of_week][b.period_index] = {
          period_index: b.period_index,
          status: 'EVENT',
          slot: null,
          booking: b
        };
      }
    }
  });

  days.forEach((day) => {
    for (let p = 1; p <= 6; p++) {
      const curCell = grid[day][p];
      const nextCell = grid[day][p + 1];
      if (curCell && nextCell && curCell.status === 'OCCUPIED' && nextCell.status === 'OCCUPIED') {
        const s1 = curCell.slot;
        const s2 = nextCell.slot;
        if (s1 && s2 && (
          (s1.subject_code && s1.subject_code === s2.subject_code) ||
          (s1.course_type === 'PRACTICAL' && s2.course_type === 'PRACTICAL') ||
          (s1.lab_name && s1.lab_name === s2.lab_name) ||
          (s1.sec_dept && s1.section_name && s1.sec_dept === s2.sec_dept && s1.section_name === s2.section_name && (s1.subject_code === s2.subject_code || (s1.faculty_id && s1.faculty_id === s2.faculty_id)))
        )) {
          s1.is_continuous = true;
          s1.is_continuous_start = true;
          s1.continuous_part = 1;
          s1.continuous_total = 2;
          s1.continuous_span = `P${p} - P${p + 1}`;
          s1.continuous_start_time = s1.start_time;
          s1.continuous_end_time = s2.end_time;
          s1.continuous_label = `2-Period Continuous Lab (P${p} - P${p + 1})`;

          s2.is_continuous = true;
          s2.is_continuous_start = false;
          s2.continuous_part = 2;
          s2.continuous_total = 2;
          s2.continuous_span = `P${p} - P${p + 1}`;
          s2.continuous_start_time = s1.start_time;
          s2.continuous_end_time = s2.end_time;
          s2.continuous_label = '2-Period Continuous Lab (Part 2 of 2)';
        }
      }
    }
  });

  return {
    facility: {
      room_id: roomId,
      lab_id: labId,
      name: lab ? lab.name : (room ? room.room_number : roomId),
      room_number: room ? room.room_number : (lab ? lab.room_id : ''),
      facility_type: room ? room.room_type : 'LABORATORY',
      capacity: lab ? lab.capacity : (room ? room.capacity : 0),
      equipment_details: lab ? lab.equipment_details : (room ? room.facilities_description : ''),
      incharge: lab ? {
        name: lab.incharge_name,
        designation: lab.incharge_designation,
        email: lab.incharge_email
      } : null
    },
    grid,
    slots,
    bookings
  };
}

async function getFreeFacultyForPeriod(dayOfWeek, periodIndex, excludeFacultyId = null, departmentId = 'CSE', schoolId = null) {
  const pIndex = parseInt(periodIndex, 10);

  let facQuery = `
    SELECT s.staff_id, s.full_name, s.designation, s.official_email, s.photo_url, s.department_id
    FROM staff s
    WHERE s.category = 'TEACHING'
  `;
  const facParams = [];

  if (departmentId && departmentId !== 'ALL') {
    facParams.push(String(departmentId).trim().toUpperCase());
    facQuery += ` AND s.department_id = $${facParams.length}`;
  } else if (schoolId && schoolId !== 'ALL') {
    facParams.push(String(schoolId).trim().toUpperCase());
    facQuery += ` AND s.department_id IN (SELECT department_id FROM departments WHERE school_id = $${facParams.length})`;
  }
  facQuery += ' ORDER BY s.full_name ASC';

  const [allFaculty, busyRegular, busySubstitute] = await Promise.all([
    db.all(facQuery, facParams),
    db.all(
      `
        SELECT DISTINCT ts.faculty_id, sub.subject_code, sec.section_name, sem.semester_number, r.room_number
        FROM timetable_slots ts
        JOIN subjects sub ON ts.subject_id = sub.subject_id
        JOIN sections sec ON ts.section_id = sec.section_id
        JOIN semesters sem ON sec.semester_id = sem.semester_id
        JOIN rooms r ON ts.room_id = r.room_id
        JOIN timetable_versions tv ON ts.version_id = tv.version_id
        WHERE ts.day_of_week = $1
          AND ts.period_index = $2
          AND tv.status = 'PUBLISHED'
      `,
      [dayOfWeek, pIndex]
    ),
    db.all(
      `
        SELECT DISTINCT cs.substitute_faculty_id, cs.reason
        FROM class_substitutions cs
        WHERE cs.day_of_week = $1
          AND cs.period_index = $2
          AND cs.status = 'APPROVED'
      `,
      [dayOfWeek, pIndex]
    )
  ]);

  const busyRegularMap = {};
  busyRegular.forEach((b) => {
    busyRegularMap[b.faculty_id] = b;
  });

  const busySubstMap = {};
  busySubstitute.forEach((b) => {
    busySubstMap[b.substitute_faculty_id] = b;
  });

  const availableList = [];
  const busyList = [];

  allFaculty.forEach((fac) => {
    if (excludeFacultyId && fac.staff_id === excludeFacultyId) {
      return;
    }

    const regConflict = busyRegularMap[fac.staff_id];
    const substConflict = busySubstMap[fac.staff_id];

    if (!regConflict && !substConflict) {
      availableList.push({
        ...fac,
        is_free: true,
        current_status: 'FREE',
        conflict_details: null
      });
    } else {
      const conflictMsg = regConflict
        ? `Scheduled in Sem ${regConflict.semester_number} Sec ${regConflict.section_name} (${regConflict.subject_code}) in ${regConflict.room_number}`
        : 'Already assigned as a substitute for another period';

      busyList.push({
        ...fac,
        is_free: false,
        current_status: 'BUSY',
        conflict_details: conflictMsg
      });
    }
  });

  return {
    dayOfWeek,
    periodIndex: pIndex,
    availableFacultyCount: availableList.length,
    busyFacultyCount: busyList.length,
    availableFaculty: availableList,
    busyFaculty: busyList
  };
}

async function createFacility(data, user = {}, ip = '127.0.0.1') {
  const type = (data.room_type || data.type || 'CLASSROOM').toUpperCase();
  if (type === 'LABORATORY') {
    return laboratoryService.createLaboratory(data, user, ip);
  }

  const {
    room_id,
    department_id = 'CSE',
    room_number,
    capacity = 70,
    facilities_description = 'Smart Board, High-Lumen Projector, Audio System'
  } = data;

  if (!room_number || !room_number.trim()) {
    throw new Error('Room name / number is required.');
  }

  const cap = parseInt(capacity, 10);
  if (isNaN(cap) || cap <= 0) {
    throw new Error('Capacity must be a positive integer.');
  }

  const rawDept = department_id || (user && user.departmentId) || (user && user.role === 'DEAN' ? null : 'CSE');
  const dept = rawDept ? String(rawDept).trim().toUpperCase() : null;
  if (user && user.role) {
    await assertDepartmentScope(user, dept, 'Forbidden: Cannot create a facility outside your department or school scope.');
  }
  const roomId = (room_id && room_id.trim())
    ? room_id.trim()
    : `ROOM-${dept || 'GEN'}-${crypto.randomUUID().substring(0, 5).toUpperCase()}`;

  await db.transaction(async (tx) => {
    await tx.run(
      `
        INSERT INTO rooms (room_id, department_id, room_number, room_type, capacity, facilities_description)
        VALUES ($1, $2, $3, 'CLASSROOM', $4, $5)
        ON CONFLICT (room_id) DO UPDATE SET
          department_id = EXCLUDED.department_id,
          room_number = EXCLUDED.room_number,
          room_type = 'CLASSROOM',
          capacity = EXCLUDED.capacity,
          facilities_description = EXCLUDED.facilities_description
      `,
      [roomId, dept, room_number.trim(), cap, facilities_description]
    );

    await tx.run(
      `
        INSERT INTO audit_logs (log_id, admin_id, admin_name, action, entity_name, entity_id, old_value, new_value, ip_address)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        `AUD-${crypto.randomUUID().substring(0, 8).toUpperCase()}`,
        user.userId || 'ADMIN',
        user.fullName || 'Administrator',
        'CREATE_CLASSROOM',
        'ROOM',
        roomId,
        null,
        JSON.stringify({ room_id: roomId, room_number: room_number.trim(), capacity: cap, department_id: dept }),
        ip
      ]
    );
  });

  await invalidateAcademicCaches('availability');
  return db.get('SELECT * FROM rooms WHERE room_id = $1', [roomId]);
}

async function updateFacility(facilityId, updates, user = {}, ip = '127.0.0.1') {
  const lab = await db.get('SELECT lab_id FROM laboratories WHERE lab_id = $1 OR room_id = $2', [facilityId, facilityId]);
  if (lab) {
    return laboratoryService.updateLaboratory(lab.lab_id, updates, user, ip);
  }

  const room = await db.get('SELECT * FROM rooms WHERE room_id = $1', [facilityId]);
  if (!room) {
    const err = new Error(`Facility '${facilityId}' was not found.`);
    err.status = 404;
    throw err;
  }

  const roomNumber = updates.room_number !== undefined ? updates.room_number.trim() : room.room_number;
  const dept = updates.department_id !== undefined ? updates.department_id.toUpperCase() : room.department_id;
  if (user && user.role) {
    await assertDepartmentScope(user, room.department_id, 'Forbidden: Cannot modify facilities outside your department or school scope.');
    await assertDepartmentScope(user, dept, 'Forbidden: Cannot reassign a facility outside your department or school scope.');
  }
  const desc = updates.facilities_description !== undefined ? updates.facilities_description : (updates.equipment_details || room.facilities_description);

  let cap = room.capacity;
  if (updates.capacity !== undefined) {
    const parsedCap = parseInt(updates.capacity, 10);
    if (isNaN(parsedCap) || parsedCap <= 0) {
      throw new Error('Capacity must be a positive integer.');
    }
    cap = parsedCap;
  }

  await db.transaction(async (tx) => {
    await tx.run(
      `
        UPDATE rooms
        SET room_number = $1, capacity = $2, facilities_description = $3, department_id = $4
        WHERE room_id = $5
      `,
      [roomNumber, cap, desc, dept, facilityId]
    );

    await tx.run(
      `
        INSERT INTO audit_logs (log_id, admin_id, admin_name, action, entity_name, entity_id, old_value, new_value, ip_address)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        `AUD-${crypto.randomUUID().substring(0, 8).toUpperCase()}`,
        user.userId || 'ADMIN',
        user.fullName || 'Administrator',
        'UPDATE_FACILITY',
        'ROOM',
        facilityId,
        JSON.stringify({ capacity: room.capacity, room_number: room.room_number }),
        JSON.stringify({ capacity: cap, room_number: roomNumber }),
        ip
      ]
    );
  });

  await invalidateAcademicCaches('availability');
  return db.get('SELECT * FROM rooms WHERE room_id = $1', [facilityId]);
}

async function deleteFacility(facilityId, user = {}, ip = '127.0.0.1') {
  const lab = await db.get('SELECT lab_id FROM laboratories WHERE lab_id = $1 OR room_id = $2', [facilityId, facilityId]);
  if (lab) {
    return laboratoryService.deleteLaboratory(lab.lab_id, user, ip);
  }

  const room = await db.get('SELECT * FROM rooms WHERE room_id = $1', [facilityId]);
  if (!room) {
    const err = new Error(`Facility '${facilityId}' was not found.`);
    err.status = 404;
    throw err;
  }
  if (user && user.role) {
    await assertDepartmentScope(user, room.department_id, 'Forbidden: Cannot delete facilities outside your department or school scope.');
  }

  const activeSlots = await db.get('SELECT COUNT(*)::int as count FROM timetable_slots WHERE room_id = $1', [facilityId]);
  if (activeSlots.count > 0) {
    throw new Error(`Cannot delete facility '${facilityId}': ${activeSlots.count} timetable slots are currently assigned to this room. Reassign them first.`);
  }

  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM rooms WHERE room_id = $1', [facilityId]);
    await tx.run(
      `
        INSERT INTO audit_logs (log_id, admin_id, admin_name, action, entity_name, entity_id, old_value, new_value, ip_address)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        `AUD-${crypto.randomUUID().substring(0, 8).toUpperCase()}`,
        user.userId || 'ADMIN',
        user.fullName || 'Administrator',
        'DELETE_ROOM',
        'ROOM',
        facilityId,
        JSON.stringify(room),
        null,
        ip
      ]
    );
  });

  await invalidateAcademicCaches('availability');
  return { success: true, facilityId, message: `Facility '${room.room_number}' deleted successfully.` };
}

const { getRoleSpecificDashboard: loadRoleDashboardCore } = require('./roleDashboardService');

async function getRoleSpecificDashboard(user = null, filters = {}) {
  return loadRoleDashboardCore(user, filters, getFreeFacultyForPeriod);
}

async function planFacilityEvent(data, currentUser, ipAddress = '127.0.0.1') {
  if (!currentUser) {
    throw new Error('Authentication required: Please log in to plan and reserve facilities.');
  }

  const facilityId = (data.facilityId || data.facility_id || '').trim();
  const title = (data.title || data.eventName || data.event_name || '').trim();
  const clubName = (data.clubName || data.club_name || '').trim();
  const description = (data.description || '').trim();
  const bookingDate = data.bookingDate || data.booking_date || new Date().toISOString().split('T')[0];
  const dayOfWeek = (data.dayOfWeek || data.day_of_week || '').toUpperCase().trim();
  const periodIndex = data.periodIndex != null ? parseInt(data.periodIndex, 10) : null;
  const duration = data.duration != null ? Math.max(1, Math.min(7, parseInt(data.duration, 10))) : 1;
  const coordinatorName = (data.coordinatorName || data.coordinator_name || currentUser.fullName || '').trim();
  const coordinatorRoll = (data.coordinatorRoll || data.coordinator_roll || currentUser.pnrno || '').trim();
  const coordinatorContact = (data.coordinatorContact || data.coordinator_contact || '').trim();
  const facultyMentor = (data.facultyMentor || data.faculty_mentor || '').trim();
  const expectedAttendees = data.expectedAttendees ? parseInt(data.expectedAttendees, 10) : null;

  if (!facilityId || !title || !dayOfWeek) {
    throw new Error('Facility, Event Title, and Day of Week are required.');
  }

  const [room, lab] = await Promise.all([
    db.get('SELECT * FROM rooms WHERE room_id = $1 OR room_number = $2', [facilityId, facilityId]),
    db.get('SELECT * FROM laboratories WHERE lab_id = $1 OR room_id = $2', [facilityId, facilityId])
  ]);

  if (!room && !lab) {
    throw new Error(`Facility '${facilityId}' was not found in institutional directory.`);
  }

  const rawFacilityType = lab ? 'LABORATORY' : (room ? (room.room_type || 'CLASSROOM') : 'CLASSROOM');
  const validFacilityTypes = ['CLASSROOM', 'LABORATORY', 'SEMINAR_HALL', 'AUDITORIUM', 'WORKSHOP', 'DRAWING_HALL', 'CONFERENCE_HALL', 'FACILITY'];
  const facilityType = validFacilityTypes.includes(rawFacilityType) ? rawFacilityType : (lab ? 'LABORATORY' : 'CLASSROOM');
  const facilityName = lab ? lab.name : `${room.room_type === 'SEMINAR_HALL' ? 'Seminar Hall' : room.room_type === 'AUDITORIUM' ? 'Auditorium' : 'Room'} ${room.room_number}`;
  const effectiveRoomId = room ? room.room_id : lab.room_id;
  const effectiveLabId = lab ? lab.lab_id : null;

  const targetPeriods = periodIndex ? Array.from({ length: duration }, (_, i) => periodIndex + i) : [null];

  for (const p of targetPeriods) {
    if (p) {
      if (p > 7) {
        throw new Error(`Requested booking exceeds daily academic periods (Period ${p} does not exist; maximum is Period 7).`);
      }

      const facMatchIds = Array.from(
        new Set(
          [
            effectiveRoomId,
            effectiveLabId,
            room ? room.room_number : null,
            facilityId
          ]
            .map((v) => String(v || '').trim())
            .filter(Boolean)
        )
      );
      const idPh1 = facMatchIds.map((_, i) => `$${i + 1}`).join(', ');
      const idPh2 = facMatchIds.map((_, i) => `$${facMatchIds.length + i + 1}`).join(', ');
      const dayIdx = facMatchIds.length * 2 + 1;
      const periodIdx = dayIdx + 1;

      const timetableSlot = await db.get(
        `
          SELECT ts.*, sub.subject_code, sub.subject_name, sec.section_name, sem.semester_number, st.full_name as faculty_name
          FROM timetable_slots ts
          JOIN subjects sub ON ts.subject_id = sub.subject_id
          JOIN sections sec ON ts.section_id = sec.section_id
          JOIN semesters sem ON sec.semester_id = sem.semester_id
          JOIN staff st ON ts.faculty_id = st.staff_id
          JOIN timetable_versions tv ON ts.version_id = tv.version_id
          WHERE (ts.room_id IN (${idPh1}) OR ts.lab_id IN (${idPh2}))
            AND ts.day_of_week = $${dayIdx}
            AND ts.period_index = $${periodIdx}
            AND tv.status = 'PUBLISHED'
            AND ts.version_id = (
              SELECT tv2.version_id
              FROM timetable_versions tv2
              WHERE tv2.department_id = tv.department_id
                AND tv2.status = 'PUBLISHED'
              ORDER BY tv2.published_at DESC NULLS LAST, tv2.version_number DESC
              LIMIT 1
            )
        `,
        [...facMatchIds, ...facMatchIds, dayOfWeek, p]
      );

      if (timetableSlot) {
        const err = new Error(
          `Facility Conflict: ${facilityName} is already scheduled for regular class ${timetableSlot.subject_code} (${timetableSlot.subject_name}) with faculty ${timetableSlot.faculty_name} in Sem ${timetableSlot.semester_number} Sec ${timetableSlot.section_name} on ${dayOfWeek} Period ${p}. Regular timetable hours cannot be booked.`
        );
        err.status = 409;
        throw err;
      }

      const existingFacBooking = await db.get(
        `
          SELECT * FROM facility_bookings
          WHERE (facility_id = $1 OR facility_id = $2 OR facility_id = $3)
            AND day_of_week = $4
            AND (period_index = $5 OR period_index IS NULL)
            AND status IN ('CONFIRMED', 'PENDING')
        `,
        [facilityId, effectiveRoomId, effectiveLabId || '', dayOfWeek, p]
      );

      if (existingFacBooking) {
        throw new Error(
          `Facility already booked: Event '${existingFacBooking.title}' (${existingFacBooking.club_name || 'Event'}) is already scheduled/pending in ${facilityName} on ${dayOfWeek} Period ${p} by coordinator ${existingFacBooking.coordinator_name}.`
        );
      }

      if (effectiveLabId) {
        const existingLabBooking = await db.get(
          `
            SELECT * FROM lab_bookings
            WHERE lab_id = $1
              AND day_of_week = $2
              AND (period_index = $3 OR period_index IS NULL)
              AND status IN ('CONFIRMED', 'PENDING')
          `,
          [effectiveLabId, dayOfWeek, p]
        );

        if (existingLabBooking) {
          throw new Error(
            `Laboratory already booked: '${existingLabBooking.title}' is scheduled on ${dayOfWeek} Period ${p}.`
          );
        }
      }
    }
  }

  const primaryBookingId = `EVT-FAC-${crypto.randomUUID().substring(0, 8).toUpperCase()}`;

  await db.transaction(async (tx) => {
    for (let idx = 0; idx < targetPeriods.length; idx++) {
      const p = targetPeriods[idx];
      const bookingId = idx === 0 ? primaryBookingId : `${primaryBookingId}-${p}`;

      const spName = `sp_fb_insert_${idx}`;
      await tx.run(`SAVEPOINT ${spName}`);
      try {
        await tx.run(
          `
            INSERT INTO facility_bookings (
              booking_id, facility_id, facility_name, facility_type, title, club_name, description,
              booking_date, day_of_week, period_index, coordinator_name, coordinator_roll,
              coordinator_contact, faculty_mentor, expected_attendees, booked_by_user_id, status
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'CONFIRMED')
          `,
          [
            bookingId,
            facilityId,
            facilityName,
            facilityType,
            title,
            clubName || 'Student Chapter / Society',
            description || null,
            bookingDate,
            dayOfWeek,
            p,
            coordinatorName,
            coordinatorRoll || null,
            coordinatorContact || null,
            facultyMentor || null,
            expectedAttendees || null,
            currentUser.userId
          ]
        );
        await tx.run(`RELEASE SAVEPOINT ${spName}`);
      } catch (insertErr) {
        await tx.run(`ROLLBACK TO SAVEPOINT ${spName}`);
        if (insertErr.message && insertErr.message.includes('facility_bookings_facility_type_check')) {
          // If the underlying database table has a legacy 2-value check constraint ('CLASSROOM', 'LABORATORY'),
          // fall back to 'CLASSROOM' so booking for seminar halls, auditoriums, etc. never fails!
          const fallbackType = (facilityType === 'LABORATORY' || lab) ? 'LABORATORY' : 'CLASSROOM';
          await tx.run(
            `
              INSERT INTO facility_bookings (
                booking_id, facility_id, facility_name, facility_type, title, club_name, description,
                booking_date, day_of_week, period_index, coordinator_name, coordinator_roll,
                coordinator_contact, faculty_mentor, expected_attendees, booked_by_user_id, status
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'CONFIRMED')
            `,
            [
              bookingId,
              facilityId,
              facilityName,
              fallbackType,
              title,
              clubName || 'Student Chapter / Society',
              description || null,
              bookingDate,
              dayOfWeek,
              p,
              coordinatorName,
              coordinatorRoll || null,
              coordinatorContact || null,
              facultyMentor || null,
              expectedAttendees || null,
              currentUser.userId
            ]
          );
        } else {
          throw insertErr;
        }
      }

      if (effectiveLabId) {
        await tx.run(
          `
            INSERT INTO lab_bookings (
              booking_id, lab_id, title, description, booking_date, day_of_week,
              period_index, coordinator_name, booked_by_user_id, status
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'CONFIRMED')
          `,
          [
            bookingId,
            effectiveLabId,
            title,
            description || null,
            bookingDate,
            dayOfWeek,
            p,
            coordinatorName,
            currentUser.userId
          ]
        );
      }
    }

    await tx.run(
      `
        INSERT INTO audit_logs (log_id, admin_id, admin_name, action, entity_name, entity_id, old_value, new_value, ip_address)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        `AUD-${crypto.randomUUID().substring(0, 8).toUpperCase()}`,
        currentUser.userId,
        currentUser.fullName,
        'EVENT_FACILITY_BOOKED',
        facilityType,
        facilityId,
        null,
        JSON.stringify({ bookingId: primaryBookingId, title, dayOfWeek, periodIndex, duration, facilityName }),
        ipAddress
      ]
    );
  });

  // Real-time campus broadcast
  broadcast('booking_change', {
    action: 'CREATED',
    bookingId: primaryBookingId,
    facilityId,
    dayOfWeek,
    periodIndex,
    duration,
    status: 'CONFIRMED'
  });

  return {
    bookingId: primaryBookingId,
    facilityId,
    facilityName,
    facilityType,
    title,
    clubName,
    dayOfWeek,
    periodIndex,
    duration,
    bookingDate,
    coordinatorName,
    status: 'CONFIRMED',
    message: `Event "${title}" successfully scheduled in ${facilityName} for ${dayOfWeek} Period ${periodIndex}${duration > 1 ? ` to Period ${periodIndex + duration - 1}` : ''}!`
  };
}

async function getLiveClassesByCohort(dayOfWeek, periodIndex, departmentId, schoolId = null) {
  const day = dayOfWeek || getInstitutionalDayOfWeek();
  const pIndex = periodIndex || getCurrentPeriodIndex();

  let query = `
    SELECT ts.slot_id, ts.section_id, sec.section_name, sec.department_id, sem.semester_number,
           ts.day_of_week, ts.period_index, ts.start_time, ts.end_time,
           sub.subject_code, sub.subject_name, sub.course_type,
           st.full_name as faculty_name, st.designation as faculty_designation,
           r.room_number, r.room_id, ts.is_laboratory,
           l.name as lab_name, l.lab_id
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
  `;
  const params = [day, pIndex];
  if (departmentId && departmentId !== 'ALL') {
    params.push(String(departmentId).trim().toUpperCase());
    query += ` AND sec.department_id = $${params.length}`;
  } else if (schoolId && schoolId !== 'ALL') {
    params.push(String(schoolId).trim().toUpperCase());
    query += ` AND sec.department_id IN (SELECT department_id FROM departments WHERE school_id = $${params.length})`;
  }
  query += ' ORDER BY sec.department_id, sem.semester_number, sec.section_name';

  const [slots, substs] = await Promise.all([
    db.all(query, params),
    db.all(
      `
        SELECT cs.*, st.full_name as substitute_faculty_name
        FROM class_substitutions cs
        JOIN staff st ON cs.substitute_faculty_id = st.staff_id
        WHERE cs.day_of_week = $1 AND cs.period_index = $2 AND cs.status = 'APPROVED'
      `,
      [day, pIndex]
    )
  ]);

  const substMap = {};
  substs.forEach((s) => {
    substMap[s.slot_id] = s;
  });

  const resultList = slots.map((s) => {
    const sub = substMap[s.slot_id];
    return {
      section_id: s.section_id,
      cohort_label: `${s.department_id} Sem ${s.semester_number} Sec ${s.section_name}`,
      department_id: s.department_id,
      semester_number: s.semester_number,
      section_name: s.section_name,
      period_index: s.period_index,
      time_range: `${s.start_time} - ${s.end_time}`,
      subject_code: s.subject_code,
      subject_name: s.subject_name,
      course_type: s.course_type,
      location: s.is_laboratory && s.lab_name ? `${s.lab_name} (${s.room_number})` : `Room ${s.room_number}`,
      room_number: s.room_number,
      is_laboratory: s.is_laboratory,
      faculty_name: sub ? sub.substitute_faculty_name : s.faculty_name,
      original_faculty_name: s.faculty_name,
      is_substituted: !!sub,
      substitution_reason: sub ? sub.reason : null
    };
  });

  return {
    dayOfWeek: day,
    periodIndex: pIndex,
    count: resultList.length,
    classes: resultList
  };
}

async function getFacilityBookings(facilityId = null) {
  let query = "SELECT * FROM facility_bookings WHERE status = 'CONFIRMED'";
  const params = [];
  if (facilityId && facilityId !== 'ALL') {
    query += ' AND (facility_id = $1 OR facility_name = $2)';
    params.push(facilityId, facilityId);
  }
  query += ' ORDER BY booking_date DESC, period_index ASC';
  return db.all(query, params);
}

async function cancelFacilityBooking(bookingId, currentUser, ipAddress = '127.0.0.1') {
  if (!currentUser) {
    const err = new Error('Authentication required.');
    err.status = 401;
    throw err;
  }

  const booking = await db.get('SELECT * FROM facility_bookings WHERE booking_id = $1', [bookingId]);
  if (!booking) {
    const err = new Error('Booking not found.');
    err.status = 404;
    throw err;
  }

  const isOwner = currentUser.userId === booking.booked_by_user_id;
  const isAuthority = currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'DEAN' || currentUser.role === 'DEPT_ADMIN';

  if (!isOwner && !isAuthority) {
    const err = new Error('Access denied: You can only cancel events you booked, or must be an administrator.');
    err.status = 403;
    throw err;
  }
  if (!isOwner && currentUser.role !== 'SUPER_ADMIN') {
    const targetDept = await resolveBookingDepartmentId(booking);
    await assertDepartmentScope(
      currentUser,
      targetDept,
      'Access denied: Cannot cancel facility bookings outside your department or school.'
    );
  }

  await db.transaction(async (tx) => {
    await tx.run("UPDATE facility_bookings SET status = 'CANCELLED' WHERE booking_id = $1", [bookingId]);
    await tx.run("UPDATE lab_bookings SET status = 'CANCELLED' WHERE booking_id = $1", [bookingId]);
    await tx.run(
      `
        INSERT INTO audit_logs (log_id, admin_id, admin_name, action, entity_name, entity_id, old_value, new_value, ip_address)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        `AUD-${crypto.randomUUID().substring(0, 8).toUpperCase()}`,
        currentUser.userId,
        currentUser.fullName,
        'CANCEL_FACILITY_BOOKING',
        'FACILITY_BOOKING',
        bookingId,
        JSON.stringify(booking),
        JSON.stringify({ status: 'CANCELLED' }),
        ipAddress
      ]
    );
  });

  // Real-time campus broadcast
  broadcast('booking_change', {
    action: 'CANCELLED',
    bookingId
  });

  return { success: true, bookingId, message: `Reservation for "${booking.title}" has been cancelled.` };
}

async function getClassAdjustmentRecommendations(filters = {}) {
  const {
    dayOfWeek = 'MONDAY',
    periodIndex = 1,
    departmentId = 'CSE',
    schoolId = null,
    excludeFacultyId = null
  } = filters;

  const day = (dayOfWeek || 'MONDAY').toUpperCase();
  const pIndex = parseInt(periodIndex, 10) || 1;
  const normDept = departmentId && departmentId !== 'ALL' ? String(departmentId).trim().toUpperCase() : 'ALL';
  const normSchool = normDept === 'ALL' && schoolId && schoolId !== 'ALL' ? String(schoolId).trim().toUpperCase() : null;

  const [freeFacultyResult, occupiedRoomRows, occupiedLabRows, facBookingRows, labBookingRows] = await Promise.all([
    getFreeFacultyForPeriod(day, pIndex, excludeFacultyId, normDept, normSchool),
    db.all(
      `
        SELECT DISTINCT ts.room_id
        FROM timetable_slots ts
        JOIN timetable_versions tv ON ts.version_id = tv.version_id
        WHERE ts.day_of_week = $1 AND ts.period_index = $2 AND tv.status = 'PUBLISHED'
      `,
      [day, pIndex]
    ),
    db.all(
      `
        SELECT DISTINCT ts.lab_id
        FROM timetable_slots ts
        JOIN timetable_versions tv ON ts.version_id = tv.version_id
        WHERE ts.day_of_week = $1 AND ts.period_index = $2 AND ts.is_laboratory = 1 AND ts.lab_id IS NOT NULL AND tv.status = 'PUBLISHED'
      `,
      [day, pIndex]
    ),
    db.all(
      `
        SELECT DISTINCT fb.facility_id
        FROM facility_bookings fb
        WHERE fb.day_of_week = $1 AND (fb.period_index = $2 OR fb.period_index IS NULL) AND fb.status IN ('CONFIRMED', 'PENDING')
      `,
      [day, pIndex]
    ),
    db.all(
      `
        SELECT DISTINCT lb.lab_id
        FROM lab_bookings lb
        WHERE lb.day_of_week = $1 AND (lb.period_index = $2 OR lb.period_index IS NULL) AND lb.status IN ('CONFIRMED', 'PENDING')
      `,
      [day, pIndex]
    )
  ]);

  const occupiedRooms = [...new Set([
    ...occupiedRoomRows.map((r) => r.room_id),
    ...facBookingRows.map((b) => b.facility_id),
    ...facBookingRows.filter((b) => !b.facility_id.startsWith('RM-')).map((b) => `RM-${b.facility_id}`)
  ])];
  const occupiedLabs = [...new Set([
    ...occupiedLabRows.map((l) => l.lab_id),
    ...labBookingRows.map((l) => l.lab_id),
    ...facBookingRows.map((b) => b.facility_id)
  ])];

  let roomQuery = "SELECT * FROM rooms WHERE room_type = 'CLASSROOM'";
  const roomParams = [...occupiedRooms];
  if (occupiedRooms.length > 0) {
    roomQuery += ` AND room_id NOT IN (${buildPlaceholders(occupiedRooms.length)})`;
  }
  if (normDept !== 'ALL') {
    roomParams.push(normDept);
    roomQuery += ` AND department_id = $${roomParams.length}`;
  } else if (normSchool) {
    roomParams.push(normSchool);
    roomQuery += ` AND department_id IN (SELECT department_id FROM departments WHERE school_id = $${roomParams.length})`;
  }
  roomQuery += ' ORDER BY capacity DESC';

  let labQuery = `
    SELECT l.*, r.room_number, s.full_name as incharge_name
    FROM laboratories l
    JOIN rooms r ON l.room_id = r.room_id
    LEFT JOIN staff s ON l.staff_incharge_id = s.staff_id
    WHERE 1=1
  `;
  const labParams = [...occupiedLabs];
  if (occupiedLabs.length > 0) {
    labQuery += ` AND l.lab_id NOT IN (${buildPlaceholders(occupiedLabs.length)})`;
  }
  if (normDept !== 'ALL') {
    labParams.push(normDept);
    labQuery += ` AND l.department_id = $${labParams.length}`;
  } else if (normSchool) {
    labParams.push(normSchool);
    labQuery += ` AND l.department_id IN (SELECT department_id FROM departments WHERE school_id = $${labParams.length})`;
  }
  labQuery += ' ORDER BY l.name ASC';

  const [vacantClassrooms, vacantLaboratories] = await Promise.all([
    db.all(roomQuery, roomParams),
    db.all(labQuery, labParams)
  ]);

  return {
    dayOfWeek: day,
    periodIndex: pIndex,
    departmentId,
    availableFacultyCount: freeFacultyResult.availableFacultyCount,
    availableFaculty: freeFacultyResult.availableFaculty,
    vacantClassroomsCount: vacantClassrooms.length,
    vacantClassrooms,
    vacantLaboratoriesCount: vacantLaboratories.length,
    vacantLaboratories
  };
}

module.exports = {
  getFacilityAvailability,
  getFacilityWeeklySchedule,
  getFreeFacultyForPeriod,
  getClassAdjustmentRecommendations,
  createFacility,
  updateFacility,
  deleteFacility,
  getRoleSpecificDashboard,
  planFacilityEvent,
  getLiveClassesByCohort,
  getFacilityBookings,
  cancelFacilityBooking
};
