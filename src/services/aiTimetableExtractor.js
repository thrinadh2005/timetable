/**
 * Hybrid AI + Structured Context Timetable Extractor
 * Supports:
 *  - Google Gemini Multimodal Vision (direct native PDF understanding incl. scanned PDFs & Excel text grids)
 *  - xAI Grok (https://api.x.ai/v1) & Groq / OpenAI-compatible Chat Completions JSON mode
 * Automatically enriches extraction prompts with live department subjects, faculty, rooms, and labs.
 */

const VALID_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

function getAiProviderConfig() {
  const mode = String(process.env.AI_EXTRACTION_MODE || 'auto').trim().toLowerCase();
  if (mode === 'off' || mode === 'disabled' || mode === 'deterministic') {
    return null;
  }

  const geminiKey = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (geminiKey) {
    return {
      provider: 'gemini',
      apiKey: geminiKey,
      model: String(process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
      mode
    };
  }

  const openaiKey = String(process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    return {
      provider: 'openai',
      apiKey: openaiKey,
      model: String(process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
      baseUrl: String(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
      mode
    };
  }

  const grokKey = String(process.env.GROK_API_KEY || process.env.XAI_API_KEY || process.env.GROQ_API_KEY || '').trim();
  if (grokKey) {
    const isGroqToken = Boolean(process.env.GROQ_API_KEY && !process.env.GROK_API_KEY && !process.env.XAI_API_KEY) || grokKey.startsWith('gsk_');
    return {
      provider: isGroqToken ? 'groq' : 'grok',
      apiKey: grokKey,
      model: isGroqToken
        ? String(process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim()
        : String(process.env.GROK_MODEL || 'grok-3-mini').trim(),
      baseUrl: isGroqToken
        ? 'https://api.groq.com/openai/v1'
        : String(process.env.GROK_BASE_URL || 'https://api.x.ai/v1').replace(/\/$/, ''),
      mode
    };
  }

  return null;
}

function buildSystemInstruction(departmentId, catalog = {}) {
  const subjectHints = (catalog.subjects || [])
    .slice(0, 60)
    .map((s) => `${s.subject_code}: ${s.subject_name} (${s.course_type})`)
    .join('\n');
  const facultyHints = (catalog.staff || [])
    .slice(0, 60)
    .map((f) => f.full_name)
    .join(', ');
  const labHints = (catalog.laboratories || [])
    .slice(0, 30)
    .map((l) => `${l.name} [Room ${l.room_id}]`)
    .join(', ');

  return [
    'You are a precision academic timetable extractor for GMRIT Deemed to be University.',
    `Target Department: ${departmentId}`,
    'Extract EVERY scheduled class and laboratory session from the provided document accurately.',
    'Rules:',
    '1. Valid days: MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY.',
    '2. Valid period_index: integers 1 to 7 (1=09:00-10:00, 2=10:00-11:00, 3=11:10-12:10, 4=12:10-13:10, 5=14:00-15:00, 6=15:00-16:00, 7=16:00-17:00). Skip TEA/LUNCH/BREAK.',
    '3. If a continuous laboratory spans 2 or 3 periods (e.g. merged columns P2-P3 or P5-P7), output separate slot objects for EACH covered period_index with identical subject, faculty, and lab/room.',
    '4. Use any Course/Faculty legend table at the bottom/side of the timetable to fill subject_code, subject_name, faculty_name, and room for every abbreviated cell.',
    '5. Set is_laboratory=true if the course is a LAB / PRACTICAL / WORKSHOP or scheduled in a laboratory room.',
    '6. Return strictly valid JSON with shape: { "academicYear": "2026-27", "semesterNumber": 3, "slots": [ { "day_of_week": "MONDAY", "period_index": 1, "semester_number": 3, "section_name": "A", "subject_code": "...", "subject_name": "...", "faculty_name": "...", "room": "...", "is_laboratory": false } ] }.',
    subjectHints ? `Known Department Subjects:\n${subjectHints}` : '',
    facultyHints ? `Known Department Faculty:\n${facultyHints}` : '',
    labHints ? `Known Department Laboratories:\n${labHints}` : ''
  ].filter(Boolean).join('\n');
}

function stripJsonFences(rawText) {
  const cleaned = String(rawText || '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : cleaned;
}

function normalizeAiPayload(parsed, departmentId) {
  if (!parsed || !Array.isArray(parsed.slots)) return null;

  const defaultSem = Math.min(8, Math.max(1, parseInt(parsed.semesterNumber || parsed.semester || 3, 10) || 3));
  const cleanSlots = [];

  for (const raw of parsed.slots) {
    if (!raw || typeof raw !== 'object') continue;
    const day = String(raw.day_of_week || raw.day || '').trim().toUpperCase();
    const matchedDay = VALID_DAYS.find((d) => d === day || d.startsWith(day.slice(0, 3)));
    const pIdx = parseInt(raw.period_index ?? raw.period, 10);
    if (!matchedDay || Number.isNaN(pIdx) || pIdx < 1 || pIdx > 7) continue;

    const semNum = Math.min(8, Math.max(1, parseInt(raw.semester_number ?? raw.semester ?? defaultSem, 10) || defaultSem));
    const secRaw = String(raw.section_name || raw.section || 'A').trim().toUpperCase().match(/[A-D]/);
    const secLetter = secRaw ? secRaw[0] : 'A';

    const subjectCode = String(raw.subject_code || raw.subjectCode || '').trim();
    const subjectName = String(raw.subject_name || raw.subjectName || subjectCode).trim();
    if (!subjectCode && !subjectName) continue;

    cleanSlots.push({
      day_of_week: matchedDay,
      period_index: pIdx,
      semester_number: semNum,
      section_name: secLetter,
      section_id: `${departmentId}-SEM_${semNum}-${secLetter}`,
      subject_code: subjectCode || subjectName.slice(0, 12).toUpperCase(),
      subject_name: subjectName || subjectCode,
      faculty_name: String(raw.faculty_name || raw.faculty || '').trim(),
      room: String(raw.room || raw.room_number || raw.lab_name || '').trim(),
      is_laboratory: Boolean(raw.is_laboratory || raw.isLab)
    });
  }

  if (cleanSlots.length === 0) return null;
  return {
    academicYear: String(parsed.academicYear || '2026-27').trim(),
    semesterNumber: defaultSem,
    slots: cleanSlots
  };
}

async function callGeminiExtraction({ config, systemPrompt, userPrompt, pdfBuffer = null }) {
  const parts = [{ text: `${systemPrompt}\n\n${userPrompt}` }];
  if (pdfBuffer) {
    parts.push({
      inline_data: {
        mime_type: 'application/pdf',
        data: pdfBuffer.toString('base64')
      }
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(Number(process.env.AI_EXTRACTION_TIMEOUT_MS || 28000)),
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.05,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini API ${resp.status}: ${errText.slice(0, 180)}`);
  }

  const json = await resp.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return JSON.parse(stripJsonFences(rawText));
}

async function callOpenAiExtraction({ config, systemPrompt, userPrompt }) {
  const endpoint = `${config.baseUrl}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.apiKey}`
    },
    signal: AbortSignal.timeout(Number(process.env.AI_EXTRACTION_TIMEOUT_MS || 28000)),
    body: JSON.stringify({
      model: config.model,
      temperature: 0.05,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`${config.provider.toUpperCase()} API ${resp.status}: ${errText.slice(0, 180)}`);
  }

  const json = await resp.json();
  const rawText = json?.choices?.[0]?.message?.content || '';
  return JSON.parse(stripJsonFences(rawText));
}

/**
 * Extracts normalized timetable slots using configured AI provider (Gemini PDF Vision / LLM or OpenAI).
 * Returns null gracefully when AI is unconfigured, disabled, or fails so deterministic extraction runs cleanly.
 */
async function extractTimetableWithAi({
  fileType,
  originalFilename,
  departmentId,
  catalog,
  textContent = '',
  pdfBuffer = null
}) {
  const config = getAiProviderConfig();
  if (!config) return null;

  const systemPrompt = buildSystemInstruction(departmentId, catalog);
  const userPrompt = fileType === 'PDF' && config.provider === 'gemini' && pdfBuffer
    ? `Filename: ${originalFilename}. Inspect every page, timetable grid, merged block, header, and legend inside the attached PDF and extract all slots as JSON.`
    : `Filename: ${originalFilename}\nDocument Content:\n${String(textContent || '').slice(0, 48000)}`;

  try {
    let rawJson;
    if (config.provider === 'gemini') {
      rawJson = await callGeminiExtraction({
        config,
        systemPrompt,
        userPrompt,
        pdfBuffer: fileType === 'PDF' ? pdfBuffer : null
      });
    } else {
      rawJson = await callOpenAiExtraction({
        config,
        systemPrompt,
        userPrompt
      });
    }
    const normalized = normalizeAiPayload(rawJson, departmentId);
    if (!normalized) return null;
    return {
      ...normalized,
      engine: `ai-${config.provider}`,
      model: config.model
    };
  } catch (err) {
    console.warn(`[AI Timetable Extractor] Fallback to deterministic engine (${err.message})`);
    return null;
  }
}

module.exports = {
  getAiProviderConfig,
  extractTimetableWithAi,
  normalizeAiPayload
};
