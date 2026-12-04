const crypto = require('crypto');
const path = require('path');
const XLSX = require('xlsx');
const { db } = require('../config/database');
const { logSecurityEvent } = require('../middleware/telemetry');
const { broadcast } = require('./notificationStream');
const { extractTimetableWithAi, getAiProviderConfig } = require('./aiTimetableExtractor');

// Dynamic faculty resolution uses live PostgreSQL `staff`, `subjects`, `rooms`, and `laboratories` catalogs.

const PERIOD_TIMINGS = {
  1: { start: '09:00', end: '10:00' },
  2: { start: '10:00', end: '11:00' },
  3: { start: '11:10', end: '12:10' },
  4: { start: '12:10', end: '13:10' },
  5: { start: '14:00', end: '15:00' },
  6: { start: '15:00', end: '16:00' },
  7: { start: '16:00', end: '17:00' }
};

const VALID_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const DAY_ALIASES = {
  MON: 'MONDAY', MONDAY: 'MONDAY',
  TUE: 'TUESDAY', TUES: 'TUESDAY', TUESDAY: 'TUESDAY',
  WED: 'WEDNESDAY', WEDNESDAY: 'WEDNESDAY',
  THU: 'THURSDAY', THUR: 'THURSDAY', THURS: 'THURSDAY', THURSDAY: 'THURSDAY',
  FRI: 'FRIDAY', FRIDAY: 'FRIDAY',
  SAT: 'SATURDAY', SATURDAY: 'SATURDAY'
};

function normalizeDayToken(raw) {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (!clean) return null;
  if (DAY_ALIASES[clean]) return DAY_ALIASES[clean];
  return VALID_DAYS.find((d) => clean.startsWith(d.slice(0, 3)) && clean.length >= 3) || null;
}

function stripAcademicTitles(name) {
  return String(name || '')
    .replace(/\b(dr|prof|mr|mrs|ms|shri|smt|miss)\.?\s+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildAcronym(name) {
  const stop = new Set(['AND', 'OF', 'THE', 'IN', 'FOR', 'TO', 'WITH', 'USING', 'LAB', 'LABORATORY']);
  const words = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !stop.has(w));
  return words.map((w) => w[0]).join('');
}

async function loadDepartmentCatalog(departmentId = 'CSE') {
  const dept = String(departmentId || 'CSE').trim().toUpperCase();
  const [subjects, staff, rooms, laboratories] = await Promise.all([
    db.all('SELECT * FROM subjects WHERE department_id = $1 ORDER BY subject_code ASC', [dept]),
    db.all("SELECT * FROM staff WHERE department_id = $1 OR category = 'TEACHING' ORDER BY full_name ASC", [dept]),
    db.all('SELECT * FROM rooms WHERE department_id = $1 ORDER BY room_number ASC', [dept]),
    db.all('SELECT * FROM laboratories WHERE department_id = $1 ORDER BY name ASC', [dept])
  ]);
  return { departmentId: dept, subjects, staff, rooms, laboratories };
}

function resolveFacultyFromCatalog(rawText, catalog) {
  if (!rawText || !String(rawText).trim()) return { id: 'FAC-TBD', name: 'Faculty To Be Assigned' };
  const rawStr = String(rawText).trim();
  const cleanUpper = rawStr.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
  const strippedClean = stripAcademicTitles(rawStr).toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();

  if (!cleanUpper || cleanUpper === 'TBD' || cleanUpper === 'STAFF' || cleanUpper === 'FACULTY') {
    return { id: 'FAC-TBD', name: 'Faculty To Be Assigned' };
  }

  const staffList = catalog?.staff || [];
  let match = staffList.find((s) => {
    const sClean = String(s.full_name || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
    const sStripped = stripAcademicTitles(s.full_name).toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
    return (
      String(s.staff_id || '').toUpperCase() === cleanUpper ||
      sClean === cleanUpper ||
      (strippedClean && sStripped === strippedClean)
    );
  });

  if (!match && strippedClean.length >= 3) {
    match = staffList.find((s) => {
      const sStripped = stripAcademicTitles(s.full_name).toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
      return sStripped.includes(strippedClean) || strippedClean.includes(sStripped);
    });
  }

  if (match) {
    return { id: match.staff_id, name: match.full_name };
  }

  const slug = cleanUpper.replace(/\s+/g, '-').slice(0, 24) || 'TBD';
  return { id: `FAC-${slug}`, name: rawStr };
}

function resolveSubjectFromCatalog(rawCode, rawName = '', courseTypeHint = '', catalog = null) {
  const codeClean = String(rawCode || 'GEN101').trim().toUpperCase();
  const nameClean = String(rawName || '').trim();
  const nameUpper = nameClean.toUpperCase();
  const subjects = catalog?.subjects || [];

  const sub =
    subjects.find((s) => String(s.subject_code || '').toUpperCase() === codeClean) ||
    subjects.find((s) => String(s.subject_name || '').toUpperCase() === codeClean) ||
    subjects.find((s) => codeClean.length >= 2 && buildAcronym(s.subject_name) === codeClean) ||
    subjects.find((s) => nameUpper && nameUpper.length >= 4 && String(s.subject_name || '').toUpperCase().includes(nameUpper)) ||
    subjects.find((s) => codeClean.length >= 4 && String(s.subject_name || '').toUpperCase().includes(codeClean));

  const isLabHint =
    (courseTypeHint && courseTypeHint.toUpperCase().includes('LAB')) ||
    codeClean.includes('LAB') ||
    codeClean.includes('PRACTICAL') ||
    nameUpper.includes('LAB') ||
    nameUpper.includes('PRACTICAL') ||
    nameUpper.includes('WORKSHOP');

  if (sub) {
    const subIsLab = sub.course_type === 'LABORATORY';
    const effectiveIsLab = courseTypeHint ? isLabHint : (subIsLab || isLabHint);
    return {
      id: sub.subject_id,
      code: sub.subject_code,
      name: nameClean && nameClean !== codeClean && nameClean.length > sub.subject_name.length ? nameClean : sub.subject_name,
      type: effectiveIsLab ? 'LABORATORY' : (courseTypeHint || sub.course_type),
      isLab: effectiveIsLab
    };
  }

  const nameVal = nameClean || codeClean.replace(/[^A-Z0-9 ]/g, ' ').trim() || codeClean;
  const inferredLab = isLabHint || codeClean.endsWith('07') || codeClean.endsWith('08');
  return {
    id: codeClean.replace(/[^A-Z0-9_-]/g, '').slice(0, 24) || 'GEN101',
    code: codeClean.slice(0, 24),
    name: nameVal,
    type: courseTypeHint ? (isLabHint ? 'LABORATORY' : courseTypeHint) : (inferredLab ? 'LABORATORY' : 'THEORY'),
    isLab: courseTypeHint ? isLabHint : inferredLab
  };
}

function resolveRoomFromCatalog(rawRoom, isLab, defaultRoom = 'ROOM-TBD', catalog = null) {
  const labs = catalog?.laboratories || [];
  const rooms = catalog?.rooms || [];

  if (isLab) {
    const rawUpper = String(rawRoom || 'LAB-TBD').trim().toUpperCase();
    const lab = labs.find(
      (l) =>
        String(l.lab_id || '').toUpperCase() === rawUpper ||
        String(l.room_id || '').toUpperCase() === rawUpper ||
        String(l.name || '').toUpperCase().includes(rawUpper)
    );
    if (lab) {
      return { roomId: lab.room_id || rawUpper, labId: lab.lab_id, labName: lab.name, isLab: true };
    }
    const cleanLabId = `LAB-${rawUpper.replace(/[^A-Z0-9_-]/g, '-').slice(0, 24) || 'TBD'}`;
    return { roomId: rawUpper.slice(0, 32) || 'LAB-TBD', labId: cleanLabId, labName: String(rawRoom || 'Laboratory').trim(), isLab: true };
  }

  const roomClean = String(rawRoom || defaultRoom || 'ROOM-TBD').trim().toUpperCase();
  const room = rooms.find(
    (r) => String(r.room_id || '').toUpperCase() === roomClean || String(r.room_number || '').toUpperCase() === roomClean
  );
  if (room) {
    return { roomId: room.room_id, labId: null, labName: null, isLab: false };
  }
  return { roomId: roomClean.slice(0, 32) || 'ROOM-TBD', labId: null, labName: null, isLab: false };
}

function isBreakOrEmptyCell(val) {
  const clean = String(val || '').trim().toUpperCase();
  return (
    !clean ||
    clean === '-' ||
    clean === '--' ||
    clean === '---' ||
    clean === 'NA' ||
    clean === 'N/A' ||
    clean === 'NIL' ||
    clean === 'FREE' ||
    clean === 'BREAK' ||
    clean === 'TEA' ||
    clean === 'TEA BREAK' ||
    clean === 'SHORT BREAK' ||
    clean === 'LUNCH' ||
    clean === 'LUNCH BREAK' ||
    clean === 'RECESS'
  );
}

/**
 * Parses rich cell text like:
 *   "23CS507\nAI & ML Lab\n(Dr. S. Kumar)\n5-G-07"
 *   "23CS503 - Computer Networks / Dr. Rao [5-S-04]"
 *   "CN (Dr. Kumar)"
 */
function parseRichCellText(cellText, legendMap = new Map(), defaultRoom = '5-S-04', catalog = null) {
  const raw = String(cellText || '').trim();
  const lines = raw.split(/\r?\n|\s*\|\s*|\s+\/\s+/).map((l) => l.trim()).filter(Boolean);

  // Extract explicit room patterns like 5-S-04, 5-G-07, BV-102, BI-201, RM-..., LAB-...
  const roomMatch = raw.match(/\b((?:\d+-[A-Z]-\d{2})|(?:[A-Z]{2,3}-\d{2,3})|(?:RM-[A-Z0-9-]+)|(?:LAB-[A-Z0-9-]+))\b/i);
  let room = roomMatch ? roomMatch[1].toUpperCase() : '';

  // Extract faculty in parentheses e.g. "(Dr. S. Kumar)" or lines starting with Dr./Prof./Mr./Mrs./Ms.
  let faculty = '';
  const parenMatch = raw.match(/\(([^)]+)\)/);
  if (parenMatch && /dr\.|prof|mr\.|mrs\.|ms\.|[a-z]+\s+[a-z]+/i.test(parenMatch[1]) && !/batch|lab|room|part/i.test(parenMatch[1])) {
    faculty = parenMatch[1].trim();
  }
  if (!faculty) {
    const facLine = lines.find((l) => /^(?:dr|prof|mr|mrs|ms)\.?\s+/i.test(l));
    if (facLine) faculty = facLine;
  }

  // Extract subject code like 23CS503, 21EC301, CS501, 23CSL507
  const codeMatch = raw.match(/\b(\d{2}[A-Z]{2,4}\d{2,3}[A-Z]?|[A-Z]{2,4}\d{3}[A-Z]?)\b/i);
  let code = codeMatch ? codeMatch[1].toUpperCase() : '';
  let name = '';

  const cleanedPrimary = raw
    .replace(/\(([^)]+)\)/g, ' ')
    .replace(/\b((?:\d+-[A-Z]-\d{2})|(?:[A-Z]{2,3}-\d{2,3})|(?:RM-[A-Z0-9-]+)|(?:LAB-[A-Z0-9-]+))\b/gi, ' ')
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!code) {
    const firstToken = (lines[0] || cleanedPrimary).split(/[\s\-:]+/)[0]?.toUpperCase() || '';
    code = firstToken.length >= 2 && firstToken.length <= 14 ? firstToken : cleanedPrimary.slice(0, 14).toUpperCase();
  }

  const legendHit =
    legendMap.get(code) ||
    legendMap.get(cleanedPrimary.toUpperCase()) ||
    legendMap.get(String(lines[0] || '').trim().toUpperCase());

  if (legendHit) {
    code = legendHit.code || code;
    name = legendHit.name || cleanedPrimary;
    if (!faculty && legendHit.faculty) faculty = legendHit.faculty;
    if (!room && legendHit.room) room = legendHit.room;
  } else {
    name = lines.find((l) => l !== code && l !== faculty && (!room || !l.toUpperCase().includes(room))) || cleanedPrimary;
  }

  const isLab =
    Boolean(legendHit?.isLab) ||
    /\b(LAB|LABORATORY|PRACTICAL|WORKSHOP)\b/i.test(raw) ||
    /\bLAB\b/i.test(room);

  const subInfo = resolveSubjectFromCatalog(code, name, isLab ? 'LABORATORY' : 'THEORY', catalog);
  const facInfo = resolveFacultyFromCatalog(faculty, catalog);
  const roomInfo = resolveRoomFromCatalog(room || defaultRoom, subInfo.isLab || isLab, defaultRoom, catalog);

  return {
    subInfo,
    facInfo,
    roomInfo,
    isLab: Boolean(subInfo.isLab || roomInfo.isLab || isLab)
  };
}

/**
 * Extracts legend rows ("Course Code | Course Name | Faculty Name | Room") from 2D sheet rows or PDF text lines.
 */
function extractLegendMap(rowsOrLines) {
  const legendMap = new Map();
  for (const entry of rowsOrLines) {
    const parts = Array.isArray(entry)
      ? entry.map((c) => String(c || '').trim()).filter(Boolean)
      : String(entry || '').split(/\s{2,}|\t|\s*\|\s*|\s+-\s+/).map((c) => c.trim()).filter(Boolean);

    if (parts.length < 2) continue;
    if (normalizeDayToken(parts[0])) continue;

    // Pattern: [Course Code, Subject Name, Faculty Name?, Room?]
    const codeCand = parts[0].toUpperCase();
    if (/^(?:\d{2}[A-Z]{2,4}\d{2,3}[A-Z]?|[A-Z]{2,5}\d{2,3}|[A-Z]{2,6})$/.test(codeCand) && !isBreakOrEmptyCell(codeCand)) {
      const subjName = parts[1] || codeCand;
      if (subjName.length < 3 || /^P\d+$/i.test(codeCand)) continue;
      const facCand = parts[2] && !/\d+-[A-Z]-\d{2}/i.test(parts[2]) ? parts[2] : '';
      const roomCand = parts.find((p, i) => i >= 2 && /\b\d+-[A-Z]-\d{2}\b/i.test(p)) || '';
      const isLab = /lab|practical|workshop/i.test(`${codeCand} ${subjName} ${roomCand}`);
      legendMap.set(codeCand, {
        code: codeCand,
        name: subjName,
        faculty: facCand,
        room: roomCand,
        isLab
      });
    }
  }
  return legendMap;
}

/**
 * Propagates Excel !merges across spanned cells so multi-period lab blocks stay intact for every covered period.
 */
function expandSheetMerges(sheet, rows) {
  const merges = Array.isArray(sheet?.['!merges']) ? sheet['!merges'] : [];
  const grid = rows.map((r) => (Array.isArray(r) ? [...r] : []));
  for (const merge of merges) {
    const startVal = grid[merge.s.r]?.[merge.s.c];
    if (startVal === undefined || startVal === null || String(startVal).trim() === '') continue;
    for (let r = merge.s.r; r <= merge.e.r; r++) {
      if (!grid[r]) grid[r] = [];
      for (let c = merge.s.c; c <= merge.e.c; c++) {
        if (r === merge.s.r && c === merge.s.c) continue;
        if (grid[r][c] === undefined || grid[r][c] === null || String(grid[r][c]).trim() === '') {
          grid[r][c] = startVal;
        }
      }
    }
  }
  return grid;
}

/**
 * Detects columnIndex -> periodIndex (1..7) mapping while cleanly skipping Break/Tea/Lunch columns.
 */
function detectPeriodColumnMap(row, startColAfterDay = 1) {
  const colToPeriod = new Map();
  const breakCols = new Set();
  const cells = (row || []).map((c) => String(c || '').toUpperCase().trim());

  const romanMap = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };
  for (let c = startColAfterDay; c < cells.length; c++) {
    const label = cells[c];
    if (!label) continue;
    if (/TEA|BREAK|LUNCH|RECESS/.test(label)) {
      breakCols.add(c);
      continue;
    }
    const pMatch = label.match(/(?:^|\b)(?:P|PERIOD|HR|HOUR)\s*[-:.]?\s*([1-7])(?:\b|$)/);
    if (pMatch) {
      colToPeriod.set(c, parseInt(pMatch[1], 10));
      continue;
    }
    if (/^[1-7]$/.test(label)) {
      colToPeriod.set(c, parseInt(label, 10));
      continue;
    }
    if (romanMap[label]) {
      colToPeriod.set(c, romanMap[label]);
      continue;
    }
    if (/0?9[:.]00/.test(label)) colToPeriod.set(c, 1);
    else if (/10[:.]00/.test(label)) colToPeriod.set(c, 2);
    else if (/11[:.]10/.test(label)) colToPeriod.set(c, 3);
    else if (/12[:.]10/.test(label)) colToPeriod.set(c, 4);
    else if (/14[:.]00|0?2[:.]00/.test(label)) colToPeriod.set(c, 5);
    else if (/15[:.]00|0?3[:.]00/.test(label)) colToPeriod.set(c, 6);
    else if (/16[:.]00|0?4[:.]00/.test(label)) colToPeriod.set(c, 7);
  }

  return { colToPeriod, breakCols };
}

function convertAiSlotsToStaged(aiResult, deptId, catalog) {
  const converted = [];
  for (const raw of aiResult.slots || []) {
    const secId = raw.section_id || `${deptId}-SEM_${raw.semester_number || 3}-${raw.section_name || 'A'}`;
    const timing = PERIOD_TIMINGS[raw.period_index] || { start: '09:00', end: '10:00' };
    const subInfo = resolveSubjectFromCatalog(
      raw.subject_code,
      raw.subject_name,
      raw.is_laboratory ? 'LABORATORY' : 'THEORY',
      catalog
    );
    const facInfo = resolveFacultyFromCatalog(raw.faculty_name, catalog);
    const defaultRoom = `5-S-0${raw.section_name === 'A' ? '9' : raw.section_name === 'B' ? '2' : raw.section_name === 'C' ? '3' : '4'}`;
    const roomInfo = resolveRoomFromCatalog(raw.room || defaultRoom, subInfo.isLab || raw.is_laboratory, defaultRoom, catalog);
    const isLab = Boolean(subInfo.isLab || roomInfo.isLab || raw.is_laboratory);

    converted.push({
      slot_id: `AI-${secId}-${raw.day_of_week}-P${raw.period_index}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      section_id: secId,
      day_of_week: raw.day_of_week,
      period_index: raw.period_index,
      start_time: timing.start,
      end_time: timing.end,
      subject_id: subInfo.id,
      subject_code: subInfo.code,
      subject_name: subInfo.name,
      course_type: subInfo.type,
      faculty_id: facInfo.id,
      faculty_name: facInfo.name,
      room_id: roomInfo.roomId,
      is_laboratory: isLab ? 1 : 0,
      lab_id: roomInfo.labId,
      lab_name: roomInfo.labName
    });
  }
  return converted;
}

function safeParseJson(val, fallback = {}) {
  if (val && typeof val === 'object') return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

async function layoutAwarePdfPageRender(pageData) {
  const textContent = await pageData.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false });
  const rows = [];
  for (const item of textContent.items || []) {
    const str = String(item.str || '');
    if (!str) continue;
    const x = item.transform?.[4] ?? 0;
    const y = item.transform?.[5] ?? 0;
    const width = item.width ?? str.length * 4;
    let row = rows.find((r) => Math.abs(r.y - y) <= 3.5);
    if (!row) {
      row = { y, items: [] };
      rows.push(row);
    }
    row.items.push({ x, width, str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows
    .map((row) => {
      row.items.sort((a, b) => a.x - b.x);
      let line = '';
      let prevEnd = null;
      for (const it of row.items) {
        if (prevEnd !== null) {
          const gap = it.x - prevEnd;
          line += gap > 14 ? '   ' : (gap > 2.5 ? ' ' : '');
        }
        line += it.str;
        prevEnd = it.x + it.width;
      }
      return line.trim();
    })
    .filter(Boolean)
    .join('\n');
}

function extractPdfOperatorsFallback(buffer) {
  const zlib = require('zlib');
  const raw = buffer.toString('latin1');
  if (!raw.startsWith('%PDF')) return '';

  const chunks = [raw];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let match;
  while ((match = streamRegex.exec(raw)) !== null) {
    const streamBody = match[1];
    chunks.push(streamBody);
    try {
      const inflated = zlib.inflateSync(Buffer.from(streamBody, 'latin1')).toString('latin1');
      chunks.push(inflated);
    } catch {
      // Non-FlateDecode stream already pushed as plain text
    }
  }

  const lines = [];
  for (const source of chunks) {
    const btBlocks = source.match(/BT[\s\S]*?ET/g) || [];
    for (const block of btBlocks) {
      const tjMatches = block.match(/\((?:\\.|[^\\)])*\)\s*Tj|\[(?:[^\]])*\]\s*TJ/g) || [];
      for (const op of tjMatches) {
        if (op.endsWith('TJ')) {
          const parts = op.match(/\((?:\\.|[^\\)])*\)/g) || [];
          const joined = parts.map((p) => p.slice(1, -1).replace(/\\([()\\])/g, '$1')).join('');
          if (joined.trim()) lines.push(joined.trim());
        } else {
          const inner = op.replace(/\)\s*Tj$/, '').replace(/^\(/, '').replace(/\\([()\\])/g, '$1');
          if (inner.trim()) lines.push(inner.trim());
        }
      }
    }
  }
  return lines.join('\n');
}

async function parsePdfTimetable(buffer, originalFilename, deptHint = 'CSE', catalog = null) {
  const activeCatalog = catalog || (await loadDepartmentCatalog(deptHint));
  const aiConfig = getAiProviderConfig();
  let text = '';
  try {
    // Isolate buffer in its own ArrayBuffer (byteOffset === 0) so legacy pdf.js never reads pooled Node memory
    const isolatedBuffer = Buffer.allocUnsafeSlow(buffer.length);
    buffer.copy(isolatedBuffer);
    const pdf = require('pdf-parse');
    if (typeof pdf === 'function') {
      const data = await pdf(isolatedBuffer, { pagerender: layoutAwarePdfPageRender });
      text = (data && data.text) ? data.text : '';
    } else if (pdf && pdf.PDFParse) {
      const parser = new pdf.PDFParse(new Uint8Array(isolatedBuffer));
      await parser.load();
      const res = await parser.getText();
      text = (res && res.text) ? res.text : '';
    }
  } catch (parseErr) {
    console.warn('PDF text extraction warning:', parseErr.message);
  }

  if (!text || !text.trim()) {
    text = extractPdfOperatorsFallback(buffer);
  }

  // Stage 1: AI Vision / Structured LLM PDF extraction when configured (handles scanned PDFs & irregular tables too)
  if (aiConfig && (aiConfig.mode === 'ai-first' || !text.trim() || aiConfig.provider === 'gemini')) {
    const aiParsed = await extractTimetableWithAi({
      fileType: 'PDF',
      originalFilename,
      departmentId: deptHint,
      catalog: activeCatalog,
      textContent: text,
      pdfBuffer: buffer
    });
    if (aiParsed && aiParsed.slots && aiParsed.slots.length > 0) {
      const stagedSlots = convertAiSlotsToStaged(aiParsed, deptHint, activeCatalog);
      const sections = groupSlotsIntoSections(stagedSlots, deptHint, aiParsed.semesterNumber || 3);
      return {
        originalFilename,
        fileType: 'PDF',
        extractionEngine: aiParsed.engine,
        extractionModel: aiParsed.model,
        departmentId: deptHint,
        academicYear: aiParsed.academicYear || '2026-27',
        semesterNumber: sections[0]?.semesterNumber || aiParsed.semesterNumber || 3,
        semesterLabel: `${formatOrdinalSem(sections[0]?.semesterNumber || aiParsed.semesterNumber || 3)} Semester`,
        sections,
        allSlots: stagedSlots
      };
    }
  }

  if (!text || !text.trim()) {
    throw new Error(
      'PDF document appears to be scanned/image-only without extractable text. Configure GEMINI_API_KEY in .env for AI PDF vision extraction or upload as Excel (.xlsx/.csv).'
    );
  }

  const deptMatch = text.match(/Department\s*:\s*([A-Za-z& ]+)/i) || text.match(/\b(CSE|ECE|MECH|CIVIL|IT|AIML|AIDS|EEE|CHEM|BSH)\b/i);
  const deptId = deptHint || (deptMatch ? deptMatch[1].trim().toUpperCase() : 'CSE');

  const yearMatch = text.match(/Academic Year\s*[:\-]+\s*([0-9-]+)/i) || text.match(/202[0-9]-[0-9]+/);
  const academicYear = yearMatch ? yearMatch[0].replace(/[^0-9-]/g, '') : '2026-27';

  const semMatch = text.match(/Semester\s*[:\-]\s*([0-9a-zA-Z]+)/i) || originalFilename.match(/(1st|2nd|3rd|4th|5th|6th|7th|8th)/i);
  let semNumber = 3;
  if (semMatch) {
    const semDigit = semMatch[0].match(/\d+/);
    if (semDigit) semNumber = parseInt(semDigit[0], 10);
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const legendMap = extractLegendMap(lines);
  const extractedSlots = [];

  let currentSem = semNumber;
  let currentSection = 'A';
  let currentRoom = currentSem === 5 ? '5-S-09' : '5-S-10';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const semHeaderMatch = line.match(/(?:Sem(?:ester)?)\s*[:\-]?\s*([1-8])/i);
    if (semHeaderMatch) {
      currentSem = parseInt(semHeaderMatch[1], 10);
    }

    const secHeaderMatch = line.match(/Section\s*[:\-]?\s*([A-D])\b/i) || line.match(/\bSEC\s*[-:]\s*([A-D])\b/i);
    if (secHeaderMatch) {
      currentSection = secHeaderMatch[1].toUpperCase();
    }

    const roomMatch = line.match(/Room\s*(?:No\.?)?\s*[:\-]?\s*([0-9A-Za-z\-]{3,16})/i);
    if (roomMatch) {
      currentRoom = roomMatch[1].trim().toUpperCase();
    }

    // Check first token (supports MON, MONDAY, TUE, TUESDAY, etc.)
    const tokens = line.split(/\s{2,}|\t|\s*\|\s*/).map((t) => t.trim()).filter(Boolean);
    const spaceTokens = tokens.length >= 2 ? tokens : line.split(/\s+/).filter(Boolean);
    const dayFound = normalizeDayToken(spaceTokens[0]);

    if (dayFound && spaceTokens.length >= 2) {
      let periodCounter = 1;
      for (let tIdx = 1; tIdx < spaceTokens.length && periodCounter <= 7; tIdx++) {
        const val = spaceTokens[tIdx];
        if (isBreakOrEmptyCell(val)) {
          if (/^[-–—]$/.test(val)) periodCounter++;
          continue;
        }
        const rich = parseRichCellText(val, legendMap, currentRoom, activeCatalog);
        const timing = PERIOD_TIMINGS[periodCounter] || { start: '09:00', end: '10:00' };
        const secId = `${deptId}-SEM_${currentSem}-${currentSection}`;

        extractedSlots.push({
          slot_id: `PDF-${secId}-${dayFound}-P${periodCounter}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
          section_id: secId,
          day_of_week: dayFound,
          period_index: periodCounter,
          start_time: timing.start,
          end_time: timing.end,
          subject_id: rich.subInfo.id,
          subject_code: rich.subInfo.code,
          subject_name: rich.subInfo.name,
          course_type: rich.subInfo.type,
          faculty_id: rich.facInfo.id,
          faculty_name: rich.facInfo.name,
          room_id: rich.roomInfo.roomId,
          is_laboratory: rich.isLab ? 1 : 0,
          lab_id: rich.roomInfo.labId,
          lab_name: rich.roomInfo.labName
        });
        periodCounter++;
      }
    }
  }

  // Fallback to AI text extraction (e.g., OpenAI) if deterministic parsing extracted nothing
  if (extractedSlots.length === 0 && aiConfig) {
    const aiFallback = await extractTimetableWithAi({
      fileType: 'PDF',
      originalFilename,
      departmentId: deptId,
      catalog: activeCatalog,
      textContent: text,
      pdfBuffer: null
    });
    if (aiFallback && aiFallback.slots && aiFallback.slots.length > 0) {
      const aiSlots = convertAiSlotsToStaged(aiFallback, deptId, activeCatalog);
      const sections = groupSlotsIntoSections(aiSlots, deptId, aiFallback.semesterNumber || semNumber);
      return {
        originalFilename,
        fileType: 'PDF',
        extractionEngine: aiFallback.engine,
        extractionModel: aiFallback.model,
        departmentId: deptId,
        academicYear: aiFallback.academicYear || academicYear,
        semesterNumber: sections[0]?.semesterNumber || semNumber,
        semesterLabel: `${formatOrdinalSem(sections[0]?.semesterNumber || semNumber)} Semester`,
        sections,
        allSlots: aiSlots
      };
    }
  }

  if (extractedSlots.length === 0) {
    throw new Error(
      'Could not detect timetable matrix in this PDF file. Ensure the PDF contains Day/Period tables or configure GEMINI_API_KEY / OPENAI_API_KEY for AI timetable extraction.'
    );
  }

  const sections = groupSlotsIntoSections(extractedSlots, deptId, currentSem);
  return {
    originalFilename,
    fileType: 'PDF',
    extractionEngine: 'hybrid-matrix-parser',
    departmentId: deptId,
    academicYear,
    semesterNumber: sections[0]?.semesterNumber || semNumber,
    semesterLabel: `${formatOrdinalSem(sections[0]?.semesterNumber || semNumber)} Semester`,
    sections,
    allSlots: extractedSlots
  };
}

function groupSlotsIntoSections(slots, deptId, fallbackSem = 3) {
  const sectionMap = {};
  for (const slot of slots) {
    const sId = slot.section_id;
    if (!sectionMap[sId]) {
      const parts = String(sId).split('-');
      sectionMap[sId] = {
        sectionId: sId,
        departmentId: parts[0] || deptId,
        semesterNumber: parseInt((parts[1] || '').replace(/\D/g, ''), 10) || fallbackSem,
        sectionName: parts[2] || 'A',
        roomNumber: slot.room_id || '5-S-10',
        totalSlots: 0,
        slots: []
      };
    }
    sectionMap[sId].slots.push(slot);
    sectionMap[sId].totalSlots++;
  }
  return Object.values(sectionMap);
}

function formatOrdinalSem(num) {
  const n = parseInt(num, 10);
  if (isNaN(n)) return `${num}`;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

async function parseExcelTimetable(buffer, originalFilename, deptHint = 'CSE', catalog = null) {
  const activeCatalog = catalog || (await loadDepartmentCatalog(deptHint));
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetNames = workbook.SheetNames;
  if (!sheetNames || sheetNames.length === 0) {
    throw new Error('Spreadsheet does not contain any readable worksheets.');
  }

  const allSlots = [];
  let detectedSemNumber = 3;
  const serializedSheetsText = [];

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rawRows || rawRows.length < 2) continue;

    // Expand merged cells across horizontal/vertical spans (preserves multi-period lab durations!)
    const rows = expandSheetMerges(sheet, rawRows);
    serializedSheetsText.push(`--- Sheet: ${sheetName} ---\n` + XLSX.utils.sheet_to_csv(sheet));

    let defaultSecLetter = 'A';
    const cleanSheet = sheetName.toUpperCase();
    const secInTitle = cleanSheet.match(/(?:SEC(?:TION)?[\s_-]*)([A-D])\b/) || cleanSheet.match(/\b([A-D])$/);
    if (secInTitle) defaultSecLetter = secInTitle[1];

    let sheetSemNumber = 3;
    if (/\b(7|VII)\b|7TH|SEM[\s_-]*7/.test(cleanSheet)) sheetSemNumber = 7;
    else if (/\b(5|V)\b|5TH|SEM[\s_-]*5/.test(cleanSheet)) sheetSemNumber = 5;
    else if (/\b(1|I)\b|1ST|SEM[\s_-]*1/.test(cleanSheet)) sheetSemNumber = 1;
    else if (/\b(2|II)\b|2ND|SEM[\s_-]*2/.test(cleanSheet)) sheetSemNumber = 2;
    else if (/\b(4|IV)\b|4TH|SEM[\s_-]*4/.test(cleanSheet)) sheetSemNumber = 4;
    else if (/\b(6|VI)\b|6TH|SEM[\s_-]*6/.test(cleanSheet)) sheetSemNumber = 6;
    else if (/\b(8|VIII)\b|8TH|SEM[\s_-]*8/.test(cleanSheet)) sheetSemNumber = 8;
    detectedSemNumber = sheetSemNumber;

    // Check for columnar structured format first
    let headerRowIdx = -1;
    let dayColIdx = -1;
    let periodColIdx = -1;
    let codeColIdx = -1;
    let nameColIdx = -1;
    let subjectColIdx = -1;
    let facultyColIdx = -1;
    let roomColIdx = -1;
    let labColIdx = -1;
    let secColIdx = -1;
    let semColIdx = -1;
    let typeColIdx = -1;

    for (let r = 0; r < Math.min(15, rows.length); r++) {
      const row = (rows[r] || []).map((c) => String(c || '').toUpperCase().trim());
      const dIdx = row.findIndex((h) => h === 'DAY' || h.includes('DAY_OF_WEEK'));
      const pIdx = row.findIndex((h) => h === 'PERIOD' || h.includes('PERIOD_INDEX') || h === 'HOUR');
      const sIdx = row.findIndex((h) => h.includes('SUBJECT') || h.includes('COURSE') || h.includes('CODE'));

      if (dIdx !== -1 && pIdx !== -1 && sIdx !== -1) {
        headerRowIdx = r;
        dayColIdx = dIdx;
        periodColIdx = pIdx;
        codeColIdx = row.findIndex((h) => h === 'SUBJECT CODE' || h === 'COURSE CODE' || h === 'CODE' || h.includes('SUBJECT_CODE'));
        nameColIdx = row.findIndex((h) => h === 'SUBJECT NAME' || h === 'COURSE NAME' || h === 'TITLE' || h === 'NAME' || h.includes('SUBJECT_NAME'));
        subjectColIdx = codeColIdx !== -1 ? codeColIdx : sIdx;
        facultyColIdx = row.findIndex((h) => h.includes('FACULTY') || h.includes('STAFF') || h.includes('TEACHER') || h.includes('INSTRUCTOR'));
        roomColIdx = row.findIndex((h) => h === 'ROOM' || h === 'VENUE' || h.includes('ROOM_ID') || h.includes('ROOM_NUMBER'));
        labColIdx = row.findIndex((h) => h.includes('LAB') || h.includes('LABORATORY'));
        secColIdx = row.findIndex((h) => h === 'SECTION' || h === 'SEC' || h.includes('SECTION_ID'));
        semColIdx = row.findIndex((h) => h === 'SEMESTER' || h === 'SEM' || h.includes('SEMESTER_ID'));
        typeColIdx = row.findIndex((h) => h === 'TYPE' || h.includes('COURSE_TYPE'));
        break;
      }
    }

    if (headerRowIdx !== -1 && dayColIdx !== -1 && periodColIdx !== -1 && (subjectColIdx !== -1 || codeColIdx !== -1)) {
      for (let i = headerRowIdx + 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) continue;

        const dayRaw = normalizeDayToken(row[dayColIdx]);
        const periodStr = String(row[periodColIdx] || '').replace(/[^0-9]/g, '');
        const periodRaw = parseInt(periodStr, 10);

        const subCodeRaw = codeColIdx !== -1 ? String(row[codeColIdx] || '').trim() : (subjectColIdx !== -1 ? String(row[subjectColIdx] || '').trim() : '');
        const subNameRaw = nameColIdx !== -1 ? String(row[nameColIdx] || '').trim() : '';
        const facRaw = facultyColIdx !== -1 ? String(row[facultyColIdx] || '').trim() : '';
        const roomRaw = roomColIdx !== -1 ? String(row[roomColIdx] || '').trim() : (labColIdx !== -1 ? String(row[labColIdx] || '').trim() : '');
        const typeRaw = typeColIdx !== -1 ? String(row[typeColIdx] || '').toUpperCase().trim() : '';

        let rowSec = defaultSecLetter;
        if (secColIdx !== -1 && row[secColIdx]) {
          const matchSec = String(row[secColIdx]).trim().toUpperCase().match(/[A-D]/);
          if (matchSec) rowSec = matchSec[0];
        }

        let rowSem = sheetSemNumber;
        if (semColIdx !== -1 && row[semColIdx]) {
          const rawSemVal = String(row[semColIdx]).replace(/[^0-9]/g, '');
          if (rawSemVal) rowSem = parseInt(rawSemVal, 10);
        }

        const secId = `${deptHint}-SEM_${rowSem}-${rowSec}`;
        const defaultRoom = `5-S-0${rowSec === 'A' ? '9' : rowSec === 'B' ? '2' : rowSec === 'C' ? '3' : '4'}`;
        const effectiveRoom = roomRaw || defaultRoom;

        if (dayRaw && periodRaw >= 1 && periodRaw <= 7 && (subCodeRaw || subNameRaw)) {
          const isLab = typeRaw === 'LABORATORY' || subCodeRaw.toUpperCase().includes('LAB') || subNameRaw.toUpperCase().includes('LAB') || effectiveRoom.toUpperCase().includes('LAB');
          const subInfo = resolveSubjectFromCatalog(subCodeRaw, subNameRaw, typeRaw || (isLab ? 'LABORATORY' : 'THEORY'), activeCatalog);
          const facInfo = resolveFacultyFromCatalog(facRaw, activeCatalog);
          const roomInfo = resolveRoomFromCatalog(effectiveRoom, subInfo.isLab || isLab, defaultRoom, activeCatalog);
          const timing = PERIOD_TIMINGS[periodRaw] || { start: '09:00', end: '10:00' };

          allSlots.push({
            slot_id: `XLS-${secId}-${dayRaw}-P${periodRaw}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
            section_id: secId,
            day_of_week: dayRaw,
            period_index: periodRaw,
            start_time: timing.start,
            end_time: timing.end,
            subject_id: subInfo.id,
            subject_code: subInfo.code,
            subject_name: subInfo.name,
            course_type: subInfo.type,
            faculty_id: facInfo.id,
            faculty_name: facInfo.name,
            room_id: roomInfo.roomId,
            is_laboratory: (subInfo.isLab || roomInfo.isLab) ? 1 : 0,
            lab_id: roomInfo.labId,
            lab_name: roomInfo.labName
          });
        }
      }
    } else {
      // Stacked Grid / Matrix Parser with merged-cell propagation, Break column skipping & Legend lookup
      const legendMap = extractLegendMap(rows);
      let activeSem = sheetSemNumber;
      let activeSec = defaultSecLetter;
      let activeRoom = `5-S-0${activeSec === 'A' ? '9' : activeSec === 'B' ? '2' : activeSec === 'C' ? '3' : '4'}`;
      let activePeriodCols = new Map();
      let activeBreakCols = new Set();

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i] || [];
        const joinedUpper = row.map((c) => String(c || '').trim()).filter(Boolean).join(' ').toUpperCase();
        if (!joinedUpper) continue;

        // Detect stacked block section/semester/room metadata header
        const semMeta = joinedUpper.match(/(?:SEM(?:ESTER)?)\s*[:\-]?\s*([1-8])\b/);
        if (semMeta) activeSem = parseInt(semMeta[1], 10);

        const secMeta = joinedUpper.match(/(?:SECTION|SEC)\s*[:\-]?\s*([A-D])\b/);
        if (secMeta) {
          activeSec = secMeta[1];
          activeRoom = `5-S-0${activeSec === 'A' ? '9' : activeSec === 'B' ? '2' : activeSec === 'C' ? '3' : '4'}`;
        }

        const roomMeta = joinedUpper.match(/ROOM\s*(?:NO\.?)?\s*[:\-]?\s*([0-9A-Z\-]{3,14})/);
        if (roomMeta) activeRoom = roomMeta[1];

        // Detect Day/Period header row to build exact column -> period mapping
        const dayHeaderCol = row.findIndex((c) => {
          const val = String(c || '').toUpperCase().trim();
          return val === 'DAY' || val === 'DAY / PERIOD' || val === 'DAYS' || val === 'WEEKDAY';
        });
        const detected = detectPeriodColumnMap(row, dayHeaderCol >= 0 ? dayHeaderCol + 1 : 1);
        if (dayHeaderCol >= 0 || detected.colToPeriod.size >= 3) {
          if (detected.colToPeriod.size > 0) {
            activePeriodCols = detected.colToPeriod;
            activeBreakCols = detected.breakCols;
          }
          continue;
        }

        const dayColIdxFound = dayHeaderCol >= 0 ? dayHeaderCol : 0;
        const dayCand = normalizeDayToken(row[dayColIdxFound]);
        if (!dayCand) continue;

        const secId = `${deptHint}-SEM_${activeSem}-${activeSec}`;
        if (activePeriodCols.size > 0) {
          for (const [colIdx, period] of activePeriodCols.entries()) {
            const cellVal = String(row[colIdx] || '').trim();
            if (isBreakOrEmptyCell(cellVal)) continue;

            const rich = parseRichCellText(cellVal, legendMap, activeRoom, activeCatalog);
            const timing = PERIOD_TIMINGS[period] || { start: '09:00', end: '10:00' };
            allSlots.push({
              slot_id: `XLS-${secId}-${dayCand}-P${period}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
              section_id: secId,
              day_of_week: dayCand,
              period_index: period,
              start_time: timing.start,
              end_time: timing.end,
              subject_id: rich.subInfo.id,
              subject_code: rich.subInfo.code,
              subject_name: rich.subInfo.name,
              course_type: rich.subInfo.type,
              faculty_id: rich.facInfo.id,
              faculty_name: rich.facInfo.name,
              room_id: rich.roomInfo.roomId,
              is_laboratory: rich.isLab ? 1 : 0,
              lab_id: rich.roomInfo.labId,
              lab_name: rich.roomInfo.labName
            });
          }
        } else {
          // Fallback sequential non-break columns starting at col 1
          let period = 1;
          for (let colIdx = 1; colIdx < row.length && period <= 7; colIdx++) {
            if (activeBreakCols.has(colIdx)) continue;
            const cellVal = String(row[colIdx] || '').trim();
            const upperVal = cellVal.toUpperCase();
            if (upperVal === 'BREAK' || upperVal === 'TEA' || upperVal === 'LUNCH' || upperVal === 'TEA BREAK' || upperVal === 'LUNCH BREAK') {
              activeBreakCols.add(colIdx);
              continue;
            }
            if (!isBreakOrEmptyCell(cellVal)) {
              const rich = parseRichCellText(cellVal, legendMap, activeRoom, activeCatalog);
              const timing = PERIOD_TIMINGS[period] || { start: '09:00', end: '10:00' };
              allSlots.push({
                slot_id: `XLS-${secId}-${dayCand}-P${period}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
                section_id: secId,
                day_of_week: dayCand,
                period_index: period,
                start_time: timing.start,
                end_time: timing.end,
                subject_id: rich.subInfo.id,
                subject_code: rich.subInfo.code,
                subject_name: rich.subInfo.name,
                course_type: rich.subInfo.type,
                faculty_id: rich.facInfo.id,
                faculty_name: rich.facInfo.name,
                room_id: rich.roomInfo.roomId,
                is_laboratory: rich.isLab ? 1 : 0,
                lab_id: rich.roomInfo.labId,
                lab_name: rich.roomInfo.labName
              });
            }
            period++;
          }
        }
      }
    }
  }

  // Hybrid AI enhancement when configured & spreadsheet had zero deterministic matches or mode is 'ai-first'
  const aiConfig = getAiProviderConfig();
  if (aiConfig && (allSlots.length === 0 || aiConfig.mode === 'ai-first')) {
    const aiParsed = await extractTimetableWithAi({
      fileType: 'EXCEL',
      originalFilename,
      departmentId: deptHint,
      catalog: activeCatalog,
      textContent: serializedSheetsText.join('\n\n')
    });
    if (aiParsed && aiParsed.slots && aiParsed.slots.length > 0) {
      const aiSlots = convertAiSlotsToStaged(aiParsed, deptHint, activeCatalog);
      const sections = groupSlotsIntoSections(aiSlots, deptHint, aiParsed.semesterNumber || detectedSemNumber);
      return {
        originalFilename,
        fileType: 'EXCEL',
        extractionEngine: aiParsed.engine,
        extractionModel: aiParsed.model,
        departmentId: deptHint,
        academicYear: aiParsed.academicYear || '2026-27',
        semesterNumber: sections[0]?.semesterNumber || detectedSemNumber,
        semesterLabel: `${formatOrdinalSem(sections[0]?.semesterNumber || detectedSemNumber)} Semester`,
        sections,
        allSlots: aiSlots
      };
    }
  }

  if (allSlots.length === 0) {
    throw new Error('Spreadsheet does not contain any valid timetable slots matching Day, Period, and Subject columns.');
  }

  const sections = groupSlotsIntoSections(allSlots, deptHint, detectedSemNumber);
  return {
    originalFilename,
    fileType: 'EXCEL',
    extractionEngine: 'hybrid-matrix-parser',
    departmentId: deptHint,
    academicYear: '2026-27',
    semesterNumber: sections[0]?.semesterNumber || detectedSemNumber,
    semesterLabel: `${formatOrdinalSem(sections[0]?.semesterNumber || detectedSemNumber)} Semester`,
    sections,
    allSlots
  };
}

async function processAndStageDocument(buffer, originalFilename, departmentId = 'CSE', user, ipAddress = '127.0.0.1') {
  const ext = path.extname(originalFilename).toLowerCase();
  const catalog = await loadDepartmentCatalog(departmentId);
  let parsed;

  if (ext === '.pdf') {
    parsed = await parsePdfTimetable(buffer, originalFilename, departmentId, catalog);
  } else if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
    parsed = await parseExcelTimetable(buffer, originalFilename, departmentId, catalog);
  } else {
    throw new Error(`Unsupported file type: ${ext}. Supported formats are .pdf, .xlsx, .xls, and .csv.`);
  }

  const docId = `DOC-${crypto.randomUUID().substring(0, 8).toUpperCase()}`;

  await db.run(
    `
      INSERT INTO timetable_documents (doc_id, original_filename, file_type, department_id, academic_year, semester_label, total_slots_parsed, uploaded_by, status, parsed_data_json)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'STAGED', $9::jsonb)
    `,
    [
      docId,
      originalFilename,
      parsed.fileType,
      departmentId,
      parsed.academicYear,
      parsed.semesterLabel,
      parsed.allSlots.length,
      user ? user.fullName : 'Administrator',
      JSON.stringify(parsed)
    ]
  );

  logSecurityEvent('TIMETABLE_DOCUMENT_STAGED', 'INFO', `Staged ${originalFilename} (${parsed.allSlots.length} slots) by ${user ? user.email : 'Admin'}`, ipAddress, user ? user.email : 'ADMIN');

  return {
    docId,
    originalFilename,
    fileType: parsed.fileType,
    extractionEngine: parsed.extractionEngine || 'hybrid-matrix-parser',
    departmentId,
    academicYear: parsed.academicYear,
    semesterLabel: parsed.semesterLabel,
    totalSlotsParsed: parsed.allSlots.length,
    sections: parsed.sections,
    allSlots: parsed.allSlots,
    status: 'STAGED'
  };
}

async function getStagedDocument(docId) {
  const row = await db.get('SELECT * FROM timetable_documents WHERE doc_id = $1', [docId]);
  if (!row) {
    throw new Error('Staged timetable document not found.');
  }
  const parsedData = safeParseJson(row.parsed_data_json, {});
  return {
    ...row,
    parsedData,
    slots: parsedData.allSlots || parsedData.slots || []
  };
}

async function listStagedDocuments(departmentId = 'ALL') {
  if (departmentId === 'ALL') {
    return db.all('SELECT doc_id, original_filename, file_type, department_id, academic_year, semester_label, total_slots_parsed, uploaded_by, status, created_at FROM timetable_documents ORDER BY created_at DESC');
  }
  return db.all(
    'SELECT doc_id, original_filename, file_type, department_id, academic_year, semester_label, total_slots_parsed, uploaded_by, status, created_at FROM timetable_documents WHERE department_id = $1 ORDER BY created_at DESC',
    [departmentId]
  );
}

async function updateStagedDocumentSlots(docId, updatedSlots, user, ipAddress = '127.0.0.1') {
  const row = await db.get('SELECT * FROM timetable_documents WHERE doc_id = $1', [docId]);
  if (!row) {
    throw new Error('Staged timetable document not found.');
  }

  const parsed = safeParseJson(row.parsed_data_json, {});
  parsed.allSlots = updatedSlots;
  parsed.totalSlotsParsed = updatedSlots.length;

  // Re-sync sections grouping
  const sectionMap = {};
  for (const s of updatedSlots) {
    const sId = s.section_id || `${row.department_id}-SEM_1-A`;
    if (!sectionMap[sId]) {
      const parts = String(sId).split('-');
      sectionMap[sId] = {
        sectionId: sId,
        departmentId: parts[0] || row.department_id,
        semesterNumber: parseInt((parts[1] || '').replace(/\D/g, ''), 10) || 1,
        sectionName: parts[2] || 'A',
        roomNumber: s.room_id || '5-S-10',
        totalSlots: 0,
        slots: []
      };
    }
    sectionMap[sId].slots.push(s);
    sectionMap[sId].totalSlots++;
  }
  parsed.sections = Object.values(sectionMap);

  await db.run(
    `
      UPDATE timetable_documents 
      SET parsed_data_json = $1::jsonb, total_slots_parsed = $2
      WHERE doc_id = $3
    `,
    [JSON.stringify(parsed), updatedSlots.length, docId]
  );

  logSecurityEvent('TIMETABLE_STAGED_SLOTS_EDITED', 'INFO', `Document ${docId} modified by ${user.email} (${updatedSlots.length} slots)`, ipAddress, user.email);

  return {
    success: true,
    docId,
    totalSlots: updatedSlots.length,
    slots: updatedSlots,
    sections: parsed.sections
  };
}

async function commitStagedDocument(docId, user, ipAddress = '127.0.0.1') {
  const row = await db.get('SELECT * FROM timetable_documents WHERE doc_id = $1', [docId]);
  if (!row) {
    throw new Error('Staged timetable document not found.');
  }

  const parsed = safeParseJson(row.parsed_data_json, {});
  const slots = parsed.allSlots || [];
  const deptId = row.department_id;
  const academicSession = parsed.academicYear || row.academic_year || '2026-27';

  let version = await db.get(
    "SELECT * FROM timetable_versions WHERE department_id = $1 AND status = 'PUBLISHED' ORDER BY version_number DESC LIMIT 1",
    [deptId]
  );
  let versionId;

  if (!version) {
    versionId = `VER-${deptId}-V1`;
    await db.run(
      `
        INSERT INTO timetable_versions (version_id, department_id, academic_session, version_number, status, effective_from, created_by, published_at)
        VALUES ($1, $2, $3, 1, 'PUBLISHED', '2026-07-01', $4, NOW())
      `,
      [versionId, deptId, academicSession, user.fullName]
    );
  } else {
    versionId = version.version_id;
  }

  const sectionIds = [...new Set(slots.map((s) => s.section_id))];

  await db.transaction(async (tx) => {
    // Auto-ensure referenced sections, subjects, faculty, rooms, and labs exist
    // so uploading a real timetable on an empty database never fails FK checks.
    for (const sId of sectionIds) {
      const parts = String(sId).split('-');
      const secDept = parts[0] || deptId;
      const secSem = /^SEM_\d+$/.test(parts[1] || '') ? parts[1] : 'SEM_1';
      const secName = parts[2] || 'A';
      await tx.run(
        `
          INSERT INTO sections (section_id, department_id, semester_id, section_name, student_count, academic_session)
          VALUES ($1, $2, $3, $4, 64, $5)
          ON CONFLICT DO NOTHING
        `,
        [sId, secDept, secSem, secName, academicSession]
      );
      await tx.run('DELETE FROM timetable_slots WHERE section_id = $1 AND version_id = $2', [sId, versionId]);
    }

    for (const slot of slots) {
      const parts = String(slot.section_id || '').split('-');
      const slotSem = /^SEM_\d+$/.test(parts[1] || '') ? parts[1] : 'SEM_1';

      const effSubjectCode = (slot.subject_code || slot.subject_id || 'GEN101').trim().toUpperCase();
      const effSubjectId = slot.subject_id || effSubjectCode;
      const effSubjectName = slot.subject_name || effSubjectCode;
      const effCourseType = slot.course_type || (slot.is_laboratory ? 'LABORATORY' : 'THEORY');

      const effFacultyName = slot.faculty_name || 'Faculty Instructor';
      const effFacultyId = slot.faculty_id || (slot.faculty_name ? `FAC-${slot.faculty_name.replace(/[^A-Za-z0-9]/g, '-').slice(0, 20)}` : 'FAC-TBD');

      const effRoomId = slot.room_id || '5-S-10';
      const isLab = Boolean(slot.is_laboratory || effCourseType === 'LABORATORY');
      const effLabId = isLab ? (slot.lab_id || `LAB-${effRoomId.replace(/[^A-Za-z0-9]/g, '-')}`) : null;
      const effLabName = isLab ? (slot.lab_name || `${effSubjectName} Lab`) : null;

      // Ensure subject exists
      await tx.run(
        `
          INSERT INTO subjects (subject_id, department_id, semester_id, subject_code, subject_name, course_type, credits)
          VALUES ($1, $2, $3, $4, $5, $6, 3)
          ON CONFLICT(subject_id) DO NOTHING
        `,
        [effSubjectId, deptId, slotSem, effSubjectCode, effSubjectName, effCourseType]
      );

      // Ensure faculty exists
      await tx.run(
        `
          INSERT INTO staff (staff_id, department_id, full_name, category, designation, display_approved)
          VALUES ($1, $2, $3, 'TEACHING', 'Faculty Member', 1)
          ON CONFLICT(staff_id) DO NOTHING
        `,
        [effFacultyId, deptId, effFacultyName]
      );

      // Ensure room exists
      await tx.run(
        `
          INSERT INTO rooms (room_id, department_id, room_number, room_type, capacity)
          VALUES ($1, $2, $3, $4, 64)
          ON CONFLICT(room_id) DO NOTHING
        `,
        [effRoomId, deptId, effRoomId, isLab ? 'LABORATORY' : 'CLASSROOM']
      );

      // Ensure laboratory exists if lab slot
      if (isLab && effLabId) {
        await tx.run(
          `
            INSERT INTO laboratories (lab_id, department_id, name, room_id, capacity)
            VALUES ($1, $2, $3, $4, 30)
            ON CONFLICT(lab_id) DO NOTHING
          `,
          [effLabId, deptId, effLabName, effRoomId]
        );
      }

      // Attach resolved values back to slot
      slot._effSubjectId = effSubjectId;
      slot._effFacultyId = effFacultyId;
      slot._effRoomId = effRoomId;
      slot._effLabId = effLabId;
      slot._effIsLab = isLab ? 1 : 0;
    }

    const insertSql = `
      INSERT INTO timetable_slots (slot_id, version_id, section_id, day_of_week, start_time, end_time, period_index, subject_id, faculty_id, room_id, is_laboratory, lab_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    `;

    for (const slot of slots) {
      const slotId = slot.slot_id || `SLOT-${crypto.randomUUID().substring(0, 8).toUpperCase()}`;
      await tx.run(insertSql, [
        slotId,
        versionId,
        slot.section_id,
        slot.day_of_week,
        slot.start_time || '09:00',
        slot.end_time || '10:00',
        slot.period_index,
        slot._effSubjectId || slot.subject_id,
        slot._effFacultyId || slot.faculty_id,
        slot._effRoomId || slot.room_id,
        slot._effIsLab ?? (slot.is_laboratory ? 1 : 0),
        slot._effLabId || slot.lab_id || null
      ]);
    }

    await tx.run("UPDATE timetable_documents SET status = 'COMMITTED' WHERE doc_id = $1", [docId]);

    await tx.run(
      `
        INSERT INTO audit_logs (log_id, admin_id, admin_name, action, entity_name, entity_id, old_value, new_value, ip_address)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        `AUD-${crypto.randomUUID().substring(0, 8).toUpperCase()}`,
        user.userId,
        user.fullName,
        'COMMIT_INGESTED_TIMETABLE',
        'TIMETABLE_DOCUMENT',
        docId,
        `Staged Document: ${row.original_filename}`,
        `Committed ${slots.length} slots across ${sectionIds.length} sections (${sectionIds.join(', ')})`,
        ipAddress
      ]
    );
  });

  logSecurityEvent('TIMETABLE_COMMITTED_LIVE', 'INFO', `Document ${docId} committed live: ${slots.length} slots for ${deptId}`, ipAddress, user.email);

  try {
    broadcast('data_change', {
      entity: 'TIMETABLE',
      docId,
      versionId,
      departmentId: deptId,
      sections: sectionIds
    });
  } catch (bErr) {
    console.warn('[Broadcast Error]', bErr.message);
  }

  return {
    success: true,
    message: `Timetable committed successfully. ${slots.length} academic slots published across sections ${sectionIds.join(', ')}.`,
    docId,
    versionId,
    totalSlotsCommitted: slots.length,
    updatedSections: sectionIds
  };
}

async function deleteStagedDocument(docId, user, ipAddress = '127.0.0.1') {
  const existing = await db.get(
    'SELECT doc_id, original_filename, department_id, status FROM timetable_documents WHERE doc_id = $1',
    [docId]
  );
  if (!existing) {
    const err = new Error('Staged timetable document not found.');
    err.status = 404;
    throw err;
  }

  await db.run('DELETE FROM timetable_documents WHERE doc_id = $1', [docId]);

  logSecurityEvent(
    'TIMETABLE_DOCUMENT_DELETED',
    'INFO',
    `Deleted ${existing.status.toLowerCase()} timetable upload ${existing.original_filename} (${docId})`,
    ipAddress,
    user ? user.email : 'ADMIN'
  );

  try {
    broadcast('data_change', {
      entity: 'TIMETABLE_DOCUMENT',
      action: 'DELETE',
      docId,
      departmentId: existing.department_id
    });
  } catch (bErr) {
    console.warn('[Broadcast Error]', bErr.message);
  }

  return {
    success: true,
    docId,
    message: `Uploaded timetable record "${existing.original_filename}" (${docId}) deleted.`
  };
}

module.exports = {
  processAndStageDocument,
  getStagedDocument,
  listStagedDocuments,
  updateStagedDocumentSlots,
  commitStagedDocument,
  deleteStagedDocument,
  parsePdfTimetable,
  parseExcelTimetable,
  extractLegendMap,
  parseRichCellText
};
