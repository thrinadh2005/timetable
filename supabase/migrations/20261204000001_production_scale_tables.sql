-- Production-Scale Real-Time Tables & Performance Indexes (2026-12-04)

CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename TEXT PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Rotating Refresh Tokens with Reuse-Detection Families
CREATE TABLE IF NOT EXISTS public.user_refresh_tokens (
  token_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  family_id TEXT NOT NULL,
  claims_json JSONB,
  user_agent TEXT,
  ip_address TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_token_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON public.user_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON public.user_refresh_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON public.user_refresh_tokens(family_id);

-- Async Timetable Ingestion Jobs & External Storage Metadata
CREATE TABLE IF NOT EXISTS public.ingestion_jobs (
  job_id TEXT PRIMARY KEY,
  department_id TEXT,
  file_name TEXT NOT NULL,
  file_size_bytes INTEGER,
  file_sha256 TEXT,
  storage_key TEXT,
  storage_provider TEXT,
  storage_url TEXT,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED')),
  progress INTEGER NOT NULL DEFAULT 0,
  stage_message TEXT,
  doc_id TEXT,
  result_json JSONB,
  error_message TEXT,
  created_by_user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_dept ON public.ingestion_jobs(department_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_status ON public.ingestion_jobs(status, created_at DESC);

-- Audit Log Archival Table for Zero-Bloat Hot Tables
CREATE TABLE IF NOT EXISTS public.audit_logs_archive (
  log_id TEXT PRIMARY KEY,
  admin_id TEXT,
  admin_name TEXT,
  action TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  entity_id TEXT,
  old_value TEXT,
  new_value TEXT,
  ip_address TEXT,
  timestamp TIMESTAMPTZ NOT NULL,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_archive_ts ON public.audit_logs_archive(timestamp DESC);

-- High-Throughput Composite Indexes
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON public.audit_logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_req_ts ON public.telemetry_requests(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_timetable_versions_dept_status ON public.timetable_versions(department_id, status, published_at DESC);

-- Lock down Supabase PostgREST Data API exposure
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingestion_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs_archive ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.schema_migrations, public.user_refresh_tokens, public.ingestion_jobs, public.audit_logs_archive FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.schema_migrations, public.user_refresh_tokens, public.ingestion_jobs, public.audit_logs_archive FROM authenticated;
  END IF;
END $$;
