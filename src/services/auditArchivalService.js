const { db } = require('../config/database');

async function archiveOldLogs({
  auditRetentionDays = Number(process.env.AUDIT_RETENTION_DAYS || 90),
  telemetryRetentionDays = Number(process.env.TELEMETRY_RETENTION_DAYS || 30)
} = {}) {
  const safeAuditDays = Math.max(1, parseInt(auditRetentionDays, 10) || 90);
  const safeTelDays = Math.max(1, parseInt(telemetryRetentionDays, 10) || 30);

  const auditCutoff = new Date(Date.now() - safeAuditDays * 24 * 60 * 60 * 1000).toISOString();
  const telemetryCutoff = new Date(Date.now() - safeTelDays * 24 * 60 * 60 * 1000).toISOString();

  let archivedAuditCount = 0;
  let prunedTelemetryCount = 0;
  let prunedRefreshTokensCount = 0;

  await db.transaction(async (tx) => {
    const moved = await tx.run(
      `
        INSERT INTO public.audit_logs_archive
          (log_id, admin_id, admin_name, action, entity_name, entity_id, old_value, new_value, ip_address, timestamp)
        SELECT log_id, admin_id, admin_name, action, entity_name, entity_id, old_value, new_value, ip_address, timestamp
        FROM public.audit_logs
        WHERE timestamp < $1
        ON CONFLICT (log_id) DO NOTHING
      `,
      [auditCutoff]
    );
    archivedAuditCount = moved.rowCount || 0;

    await tx.run('DELETE FROM public.audit_logs WHERE timestamp < $1', [auditCutoff]);

    const prunedTel = await tx.run('DELETE FROM public.telemetry_requests WHERE timestamp < $1', [telemetryCutoff]);
    prunedTelemetryCount = prunedTel.rowCount || 0;

    const prunedTokens = await tx.run(
      'DELETE FROM public.user_refresh_tokens WHERE expires_at < NOW() OR (revoked_at IS NOT NULL AND revoked_at < $1)',
      [telemetryCutoff]
    );
    prunedRefreshTokensCount = prunedTokens.rowCount || 0;
  });

  return {
    archivedAuditCount,
    prunedTelemetryCount,
    prunedRefreshTokensCount,
    auditCutoff,
    telemetryCutoff
  };
}

module.exports = {
  archiveOldLogs
};
