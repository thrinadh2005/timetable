#!/usr/bin/env bash
set -euo pipefail

# Automated PostgreSQL logical backup (for external cron / Kubernetes CronJob -> S3/GCS)
if [ -z "${DATABASE_URL:-}" ]; then
  echo "[backup-db] ERROR: DATABASE_URL is required." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-/tmp/gmritdu-backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/gmritdu_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"
echo "[backup-db] Starting custom-format pg_dump -> ${OUT_FILE}"
pg_dump "${DATABASE_URL}" --format=custom --compress=6 --no-owner --no-acl --file="${OUT_FILE}"
sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"

# Optional external object archive via AWS CLI if BACKUP_S3_URI is configured
if [ -n "${BACKUP_S3_URI:-}" ] && command -v aws >/dev/null 2>&1; then
  aws s3 cp "${OUT_FILE}" "${BACKUP_S3_URI}/"
  aws s3 cp "${OUT_FILE}.sha256" "${BACKUP_S3_URI}/"
fi

# Clean up old local staged backups cleanly
find "${BACKUP_DIR}" -type f -mtime "+${RETENTION_DAYS}" -delete
echo "[backup-db] Completed successfully: ${OUT_FILE}"
