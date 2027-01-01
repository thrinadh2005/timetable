require('dotenv').config();
const { db, initializeSchema, closePool } = require('../config/database');
const { seedInstitutionalData } = require('./seedInstitutionalData');

const MASTER_STAFF_ROSTER = [];

async function seedDatabase(options = {}) {
  await initializeSchema();
  const force = Boolean(options.force || process.env.FORCE_SEED === 'true');
  if (!force) {
    try {
      const counts = await db.get(`
        SELECT
          (SELECT COUNT(*)::int FROM departments) AS depts,
          (SELECT COUNT(*)::int FROM rooms) AS rooms,
          (SELECT COUNT(*)::int FROM subjects) AS subjects,
          (SELECT COUNT(*)::int FROM users WHERE pnrno = 'ADMIN001') AS has_admin
      `);
      if (
        counts &&
        counts.depts >= 10 &&
        counts.rooms >= 100 &&
        counts.subjects >= 1000 &&
        counts.has_admin >= 1
      ) {
        return { skipped: true, counts };
      }
    } catch {
      // Fresh schema -> continue to full seed
    }
  }
  console.log('Synchronizing GMRITDU institutional database with verified structural configuration...');
  await seedInstitutionalData(db);
  console.log('Institutional synchronization complete: schools, departments, rooms, labs, subjects, leadership, and student portals active (0 pre-loaded faculty or sample timetables).');
  return { skipped: false };
}

if (require.main === module) {
  seedDatabase({ force: true })
    .then(async () => {
      await closePool();
      process.exitCode = 0;
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await closePool().catch(() => {});
      process.exitCode = 1;
    });
}

module.exports = { seedDatabase, MASTER_STAFF_ROSTER };
