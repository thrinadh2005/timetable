const crypto = require('crypto');
const { db } = require('../config/database');
const { archiveUploadedDocument } = require('./objectStorageService');
const { processAndStageDocument } = require('./timetableIngestionService');
const { publish, broadcast } = require('./notificationStream');

const activeJobQueue = [];

async function updateJobState(jobId, updates = {}) {
  const fields = [];
  const params = [];
  const setField = (col, val, cast = '') => {
    params.push(val);
    fields.push(`${col} = $${params.length}${cast}`);
  };

  if (updates.status !== undefined) setField('status', updates.status);
  if (updates.progress !== undefined) setField('progress', updates.progress);
  if (updates.stageMessage !== undefined) setField('stage_message', updates.stageMessage);
  if (updates.docId !== undefined) setField('doc_id', updates.docId);
  if (updates.resultJson !== undefined) setField('result_json', JSON.stringify(updates.resultJson), '::jsonb');
  if (updates.errorMessage !== undefined) setField('error_message', updates.errorMessage);
  if (updates.storageKey !== undefined) setField('storage_key', updates.storageKey);
  if (updates.storageProvider !== undefined) setField('storage_provider', updates.storageProvider);
  if (updates.storageUrl !== undefined) setField('storage_url', updates.storageUrl);
  if (updates.completed === true) fields.push('completed_at = NOW()');
  fields.push('updated_at = NOW()');

  if (fields.length === 1) return;
  params.push(jobId);
  await db.run(
    `UPDATE ingestion_jobs SET ${fields.join(', ')} WHERE job_id = $${params.length}`,
    params
  );
}

function emitProgress(userId, payload) {
  if (userId) {
    publish(userId, { type: 'INGESTION_PROGRESS', ...payload });
  }
  broadcast('ingestion_progress', payload);
}

async function runIngestionPipeline(jobId, buffer, originalFilename, deptId, user, ipAddress) {
  try {
    await updateJobState(jobId, {
      status: 'PROCESSING',
      progress: 25,
      stageMessage: 'Verifying upload integrity & archiving document'
    });
    emitProgress(user?.userId, { jobId, status: 'PROCESSING', progress: 25, originalFilename });

    let archive = { stored: false, provider: 'memory-only', storageKey: null, sha256: null, signedUrl: null };
    try {
      archive = await archiveUploadedDocument(buffer, originalFilename, deptId);
    } catch (archiveErr) {
      // External archival failures must not lose parsing metadata; log and proceed
      console.warn(`[Ingestion Queue ${jobId}] Archive skipped:`, archiveErr.message);
    }

    await updateJobState(jobId, {
      progress: 55,
      stageMessage: 'Extracting timetable grid, faculty & laboratory allocations',
      storageKey: archive.storageKey,
      storageProvider: archive.provider,
      storageUrl: archive.signedUrl
    });
    emitProgress(user?.userId, { jobId, status: 'PROCESSING', progress: 55, originalFilename });

    const result = await processAndStageDocument(buffer, originalFilename, deptId, user, ipAddress);
    const enrichedResult = { ...result, jobId, storage: archive };

    await updateJobState(jobId, {
      status: 'COMPLETED',
      progress: 100,
      stageMessage: `Extracted ${result.totalSlotsParsed} timetable slots cleanly`,
      docId: result.docId,
      resultJson: enrichedResult,
      completed: true
    });
    emitProgress(user?.userId, {
      jobId,
      status: 'COMPLETED',
      progress: 100,
      docId: result.docId,
      totalSlotsParsed: result.totalSlotsParsed,
      originalFilename
    });

    return enrichedResult;
  } catch (err) {
    await updateJobState(jobId, {
      status: 'FAILED',
      progress: 100,
      stageMessage: 'Ingestion failed',
      errorMessage: err.message,
      completed: true
    }).catch(() => {});
    emitProgress(user?.userId, {
      jobId,
      status: 'FAILED',
      progress: 100,
      error: err.message,
      originalFilename
    });
    throw err;
  }
}

async function enqueueIngestionJob(buffer, originalFilename, deptId, user, ipAddress = '127.0.0.1', options = {}) {
  const jobId = `JOB-${crypto.randomUUID().substring(0, 10).toUpperCase()}`;
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  await db.run(
    `
      INSERT INTO ingestion_jobs (job_id, department_id, file_name, file_size_bytes, file_sha256, status, progress, stage_message, created_by_user_id)
      VALUES ($1, $2, $3, $4, $5, 'QUEUED', 10, 'Queued for background extraction', $6)
    `,
    [jobId, deptId, originalFilename, buffer.length, sha256, user ? user.userId : null]
  );

  emitProgress(user?.userId, { jobId, status: 'QUEUED', progress: 10, originalFilename });

  if (options.async) {
    activeJobQueue.push(jobId);
    setImmediate(() => {
      runIngestionPipeline(jobId, buffer, originalFilename, deptId, user, ipAddress)
        .catch(() => {})
        .finally(() => {
          const idx = activeJobQueue.indexOf(jobId);
          if (idx >= 0) activeJobQueue.splice(idx, 1);
        });
    });

    return {
      queued: true,
      jobId,
      status: 'QUEUED',
      progress: 10,
      departmentId: deptId,
      originalFilename,
      pollUrl: `/api/v1/timetables/ingest/jobs/${jobId}`
    };
  }

  return runIngestionPipeline(jobId, buffer, originalFilename, deptId, user, ipAddress);
}

async function getIngestionJob(jobId) {
  const row = await db.get('SELECT * FROM ingestion_jobs WHERE job_id = $1', [jobId]);
  if (!row) {
    const err = new Error('Ingestion job not found.');
    err.status = 404;
    throw err;
  }
  return row;
}

async function listIngestionJobs(departmentId = 'ALL', limit = 25) {
  const normDept = String(departmentId || 'ALL').trim().toUpperCase();
  if (normDept && normDept !== 'ALL') {
    return db.all(
      'SELECT * FROM ingestion_jobs WHERE department_id = $1 ORDER BY created_at DESC LIMIT $2',
      [normDept, limit]
    );
  }
  return db.all('SELECT * FROM ingestion_jobs ORDER BY created_at DESC LIMIT $1', [limit]);
}

function getQueueStats() {
  return {
    activeBackgroundJobs: activeJobQueue.length
  };
}

module.exports = {
  enqueueIngestionJob,
  getIngestionJob,
  listIngestionJobs,
  getQueueStats
};
