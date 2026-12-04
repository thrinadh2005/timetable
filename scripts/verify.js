require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function collectJsFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectJsFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const jsFiles = [
    path.join(root, 'server.js'),
    ...collectJsFiles(path.join(root, 'src')),
    ...collectJsFiles(path.join(root, 'scripts'))
  ];

  for (const file of jsFiles) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  }
  console.log(`[verify] Syntax verified across ${jsFiles.length} backend & script files.`);

  process.env.NODE_ENV = 'test';
  process.env.PG_ENGINE = 'pglite';
  process.env.DATABASE_URL = 'pglite://memory';

  const { initializeSchema, db, closePool } = require('../src/config/database');
  const { seedDatabase } = require('../src/seed/seedData');

  const mig = await initializeSchema();
  await seedDatabase();

  const staffCount = await db.get('SELECT COUNT(*)::int AS cnt FROM staff');
  const slotCount = await db.get('SELECT COUNT(*)::int AS cnt FROM timetable_slots');
  const deptCount = await db.get('SELECT COUNT(*)::int AS cnt FROM departments');
  const studentAccounts = await db.get("SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'STUDENT'");

  if ((staffCount?.cnt ?? -1) !== 0 || (slotCount?.cnt ?? -1) !== 0) {
    throw new Error(`Expected zero seeded faculty/timetable slots, got staff=${staffCount?.cnt}, slots=${slotCount?.cnt}`);
  }

  console.log(
    `[verify] Migrations ok (${mig.totalFiles} files), departments=${deptCount?.cnt}, unified student logins=${studentAccounts?.cnt}, pre-seeded fake faculty/slots=0.`
  );
  await closePool();
}

main().catch((err) => {
  console.error('[verify] Failed:', err.message);
  process.exit(1);
});
