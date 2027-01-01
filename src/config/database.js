const fs = require('fs');
const path = require('path');
const { Pool, types } = require('pg');

// Preserve ISO-8601 string timestamps & numeric int8 values for existing JS contracts
types.setTypeParser(20, (val) => (val === null ? null : parseInt(val, 10))); // int8 / BIGINT / COUNT(*)
types.setTypeParser(1184, (val) => (val === null ? null : new Date(val).toISOString())); // timestamptz
types.setTypeParser(1114, (val) => (val === null ? null : new Date(`${val}Z`).toISOString())); // timestamp

const { runMigrations } = require('../services/migrationService');

let pool = null;
let pgliteInstance = null;
let initialized = false;
let lastMigrationResult = null;
const queryMetrics = {
  totalQueries: 0,
  slowQueries: 0,
  totalDurationMs: 0,
  maxDurationMs: 0
};

function getConnectionString() {
  return process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '';
}

function isPgliteMode() {
  const conn = getConnectionString();
  if (conn && !conn.startsWith('pglite://')) {
    return process.env.PG_ENGINE === 'pglite' && process.env.NODE_ENV !== 'production';
  }
  if (conn === 'pglite://memory') return true;
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_CONTAINER_PGLITE !== 'true') {
    return false;
  }
  return process.env.PG_ENGINE === 'pglite' || conn.startsWith('pglite://') || !conn;
}

function normalizeSqlTimestampFields(rows) {
  if (!Array.isArray(rows)) return rows;
  return rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      if (v instanceof Date) {
        out[k] = v.toISOString();
      } else if (typeof v === 'bigint') {
        out[k] = Number(v);
      } else {
        out[k] = v;
      }
    }
    return out;
  });
}

function createQueryRunner(executor) {
  async function query(sql, params = []) {
    const startNs = process.hrtime.bigint();
    const res = await executor.query(sql, params);
    const durMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    queryMetrics.totalQueries += 1;
    queryMetrics.totalDurationMs += durMs;
    if (durMs > queryMetrics.maxDurationMs) queryMetrics.maxDurationMs = durMs;
    if (durMs > 100) queryMetrics.slowQueries += 1;

    const rows = normalizeSqlTimestampFields(res.rows || []);
    const rowCount = typeof res.rowCount === 'number'
      ? res.rowCount
      : (typeof res.affectedRows === 'number' ? res.affectedRows : rows.length);
    return { rows, rowCount };
  }

  async function get(sql, params = []) {
    const res = await query(sql, params);
    return res.rows[0] || null;
  }

  async function all(sql, params = []) {
    const res = await query(sql, params);
    return res.rows;
  }

  async function run(sql, params = []) {
    const res = await query(sql, params);
    return {
      rowCount: res.rowCount,
      changes: res.rowCount,
      rows: res.rows
    };
  }

  async function exec(sql) {
    if (typeof executor.exec === 'function') {
      return executor.exec(sql);
    }
    return executor.query(sql);
  }

  return { query, get, all, run, exec };
}

async function getPgClientOrPglite() {
  if (isPgliteMode()) {
    if (!pgliteInstance) {
      const { PGlite } = require('@electric-sql/pglite');
      const conn = getConnectionString();
      let dataDir;
      if (conn === 'pglite://memory') {
        dataDir = undefined;
      } else if (conn.startsWith('pglite://')) {
        dataDir = conn.slice('pglite://'.length);
      } else {
        if (process.env.NODE_ENV === 'production' && process.env.ALLOW_CONTAINER_PGLITE !== 'true') {
          throw new Error('External PostgreSQL DATABASE_URL is required in production so data is never stored inside container storage.');
        }
        dataDir = path.resolve(__dirname, '../../data/gmritdu-pg');
        if (!conn) {
          console.warn('[Database] DATABASE_URL not set; using local development store (set DATABASE_URL to connect external PostgreSQL / Supabase).');
        }
      }
      if (dataDir) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      pgliteInstance = dataDir ? new PGlite(dataDir) : new PGlite();
      await pgliteInstance.waitReady;
    }
    return { mode: 'pglite', client: pgliteInstance };
  }

  if (!pool) {
    const connectionString = getConnectionString();
    if (!connectionString || connectionString.startsWith('pglite://')) {
      throw new Error(
        'External PostgreSQL DATABASE_URL (or SUPABASE_DB_URL) is required in production so data is never stored inside container storage.'
      );
    }
    const isLocal = /(localhost|127\.0\.0\.1)/i.test(connectionString);
    const useSsl = process.env.DATABASE_SSL === 'false' ? false : (!isLocal || /sslmode=require/i.test(connectionString));

    const isServerless = process.env.VERCEL === '1';
    pool = new Pool({
      connectionString,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: Number(process.env.PG_POOL_MAX || (isServerless ? 5 : 25)),
      min: Number(process.env.PG_POOL_MIN || (isServerless ? 0 : 2)),
      idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS || (isServerless ? 10000 : 30000)),
      connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 10000),
      keepAlive: !isServerless,
      statement_timeout: Number(process.env.PG_STATEMENT_TIMEOUT_MS || 15000)
    });

    pool.on('error', (err) => {
      console.error('[PostgreSQL Pool Error]', err.message);
    });
  }

  return { mode: 'pg', client: pool };
}

const db = {
  async query(sql, params = []) {
    const { client } = await getPgClientOrPglite();
    return createQueryRunner(client).query(sql, params);
  },

  async get(sql, params = []) {
    const { client } = await getPgClientOrPglite();
    return createQueryRunner(client).get(sql, params);
  },

  async all(sql, params = []) {
    const { client } = await getPgClientOrPglite();
    return createQueryRunner(client).all(sql, params);
  },

  async run(sql, params = []) {
    const { client } = await getPgClientOrPglite();
    return createQueryRunner(client).run(sql, params);
  },

  async exec(sql) {
    const { mode, client } = await getPgClientOrPglite();
    if (mode === 'pglite') {
      return client.exec(sql);
    }
    const pgClient = await client.connect();
    try {
      return await pgClient.query(sql);
    } finally {
      pgClient.release();
    }
  },

  async transaction(fn) {
    const { mode, client } = await getPgClientOrPglite();
    if (mode === 'pglite') {
      return client.transaction(async (txClient) => {
        const tx = createQueryRunner(txClient);
        return fn(tx);
      });
    }

    const pgClient = await client.connect();
    try {
      await pgClient.query('BEGIN');
      const tx = createQueryRunner(pgClient);
      const result = await fn(tx);
      await pgClient.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await pgClient.query('ROLLBACK');
      } catch (rollbackErr) {
        console.error('[PostgreSQL Rollback Error]', rollbackErr.message);
      }
      throw err;
    } finally {
      pgClient.release();
    }
  }
};

async function initializeSchema() {
  if (initialized) return lastMigrationResult;
  lastMigrationResult = await runMigrations(db);
  if (process.env.VERCEL === '1' && lastMigrationResult && lastMigrationResult.appliedNow.length === 0) {
    initialized = true;
    return lastMigrationResult;
  }
  try {
    await db.run('ALTER TABLE public.facility_bookings DROP CONSTRAINT IF EXISTS facility_bookings_facility_type_check');
    await db.run(`
      ALTER TABLE public.facility_bookings ADD CONSTRAINT facility_bookings_facility_type_check 
        CHECK (facility_type IN ('CLASSROOM', 'LABORATORY', 'SEMINAR_HALL', 'AUDITORIUM', 'WORKSHOP', 'DRAWING_HALL', 'CONFERENCE_HALL', 'FACILITY'))
    `);
  } catch (patchErr1) {
    console.warn('[DB Schema Patch] facility_type constraint warning:', patchErr1.message);
  }
  try {
    await db.run('ALTER TABLE public.facility_bookings DROP CONSTRAINT IF EXISTS facility_bookings_status_check');
    await db.run(`
      ALTER TABLE public.facility_bookings ADD CONSTRAINT facility_bookings_status_check 
        CHECK (status IN ('CONFIRMED', 'PENDING', 'CANCELLED', 'REJECTED', 'COMPLETED'))
    `);
  } catch (patchErr2) {
    console.warn('[DB Schema Patch] status constraint warning:', patchErr2.message);
  }
  await ensureUserProfileColumns();
  await ensurePerformanceIndexes();
  initialized = true;
  return lastMigrationResult;
}

async function ensureUserProfileColumns() {
  const statements = [
    'ALTER TABLE public.users ADD COLUMN IF NOT EXISTS student_roll_no TEXT',
    'ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bio TEXT',
    'ALTER TABLE public.users ADD COLUMN IF NOT EXISTS schedule_alerts BOOLEAN NOT NULL DEFAULT TRUE',
    'ALTER TABLE public.users ADD COLUMN IF NOT EXISTS lab_booking_alerts BOOLEAN NOT NULL DEFAULT TRUE',
    'ALTER TABLE public.sections ADD COLUMN IF NOT EXISTS default_room_id TEXT'
  ];
  for (const stmt of statements) {
    try {
      await db.run(stmt);
    } catch (e) {
      // Ignore if column already present or handled by migration
    }
  }
}

async function ensurePerformanceIndexes() {
  const statements = [
    'CREATE INDEX IF NOT EXISTS idx_ts_day_period ON timetable_slots(day_of_week, period_index)',
    'CREATE INDEX IF NOT EXISTS idx_ts_section_version ON timetable_slots(section_id, version_id)',
    'CREATE INDEX IF NOT EXISTS idx_ts_faculty ON timetable_slots(faculty_id)',
    'CREATE INDEX IF NOT EXISTS idx_ts_room ON timetable_slots(room_id)',
    'CREATE INDEX IF NOT EXISTS idx_ts_lab ON timetable_slots(lab_id)',
    'CREATE INDEX IF NOT EXISTS idx_lb_day_period_status ON lab_bookings(day_of_week, period_index, status)',
    'CREATE INDEX IF NOT EXISTS idx_fb_day_period_status ON facility_bookings(day_of_week, period_index, status)',
    'CREATE INDEX IF NOT EXISTS idx_cs_day_period_status ON class_substitutions(day_of_week, period_index, status)',
    'CREATE INDEX IF NOT EXISTS idx_notif_user_read ON notifications(user_id, is_read)'
  ];
  for (const stmt of statements) {
    try {
      await db.run(stmt);
    } catch (e) {
      // Ignore if table doesn't exist yet or index creation skipped
    }
  }
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
  initialized = false;
}

function getDatabaseInfo() {
  const conn = getConnectionString();
  const avgQueryMs = queryMetrics.totalQueries > 0
    ? Number((queryMetrics.totalDurationMs / queryMetrics.totalQueries).toFixed(2))
    : 0;
  return {
    engine: isPgliteMode() ? 'PostgreSQL (PGlite Embedded)' : 'PostgreSQL / Supabase Pool',
    initialized,
    sslEnabled: !isPgliteMode() && !(process.env.DATABASE_SSL === 'false') && !/(localhost|127\.0\.0\.1)/i.test(conn),
    configured: Boolean(conn) || isPgliteMode(),
    pool: pool
      ? {
          max: Number(process.env.PG_POOL_MAX || 25),
          totalCount: pool.totalCount,
          idleCount: pool.idleCount,
          waitingCount: pool.waitingCount
        }
      : null,
    migrations: lastMigrationResult,
    metrics: {
      totalQueries: queryMetrics.totalQueries,
      slowQueries: queryMetrics.slowQueries,
      avgQueryMs,
      maxQueryMs: Number(queryMetrics.maxDurationMs.toFixed(2))
    }
  };
}

module.exports = {
  db,
  initializeSchema,
  closePool,
  getDatabaseInfo
};
