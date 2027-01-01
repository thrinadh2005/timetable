const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MIGRATIONS_DIR = fs.existsSync(path.resolve(__dirname, '../../supabase/migrations'))
  ? path.resolve(__dirname, '../../supabase/migrations')
  : path.join(process.cwd(), 'supabase', 'migrations');

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function listMigrationFiles() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    return [];
  }
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

async function runMigrations(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      filename TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = listMigrationFiles();
  const existingRows = await db.all('SELECT filename, checksum FROM public.schema_migrations');
  const appliedMap = new Map(existingRows.map((r) => [r.filename, r.checksum]));

  // Bootstrap compatibility: if upgrading an existing database created before schema_migrations existed,
  // record the initial baseline migration without re-executing destructive statements if tables already exist.
  if (appliedMap.size === 0 && files.includes('20261112000000_initial_schema.sql')) {
    const usersCheck = await db.get(
      "SELECT COUNT(*)::int AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users'"
    );
    if (usersCheck && usersCheck.cnt > 0) {
      const initialPath = path.join(MIGRATIONS_DIR, '20261112000000_initial_schema.sql');
      const initialSql = fs.readFileSync(initialPath, 'utf8');
      const checksum = sha256(initialSql);
      await db.run(
        'INSERT INTO public.schema_migrations (filename, checksum) VALUES ($1, $2) ON CONFLICT (filename) DO NOTHING',
        ['20261112000000_initial_schema.sql', checksum]
      );
      appliedMap.set('20261112000000_initial_schema.sql', checksum);
    }
  }

  const appliedNow = [];
  const skipped = [];

  for (const filename of files) {
    if (appliedMap.has(filename)) {
      skipped.push(filename);
      continue;
    }

    const fullPath = path.join(MIGRATIONS_DIR, filename);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const checksum = sha256(sql);

    await db.exec(sql);
    await db.run(
      'INSERT INTO public.schema_migrations (filename, checksum) VALUES ($1, $2) ON CONFLICT (filename) DO NOTHING',
      [filename, checksum]
    );
    appliedNow.push(filename);
  }

  return {
    totalFiles: files.length,
    appliedNow,
    skipped
  };
}

module.exports = {
  MIGRATIONS_DIR,
  listMigrationFiles,
  runMigrations
};
