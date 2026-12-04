require('dotenv').config();
const { initializeSchema, closePool, getDatabaseInfo } = require('../src/config/database');

async function main() {
  const result = await initializeSchema();
  const info = getDatabaseInfo();
  console.log('[db:migrate] Engine:', info.engine);
  console.log('[db:migrate] Applied migrations:', result?.appliedNow?.length ? result.appliedNow.join(', ') : 'none (up to date)');
  await closePool();
}

main().catch((err) => {
  console.error('[db:migrate] Failed:', err.message);
  process.exit(1);
});
