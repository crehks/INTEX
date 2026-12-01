// npm run db:load: (re)creates the 35-table schema and sample data from
// db/sr&c_schema.sql in the database named in .env.
//
// Run through Node and the pg driver instead of psql, so it works on any machine
// with `npm install` and does not depend on which psql version is installed.
//
// WARNING: the schema starts with DROP TABLE IF EXISTS. Never point this at a
// database that holds real data (for example production RDS after launch).
const fs = require('fs');
const path = require('path');
const config = require('../src/config');
const { pool } = require('../src/integrations/db');

const SCHEMA = path.join(__dirname, '..', 'db', 'sr&c_schema.sql');

async function main() {
  if (config.isProduction) {
    console.error('[db:load] Refusing to run with NODE_ENV=production: the script drops every table.');
    process.exit(1);
  }

  const sql = fs.readFileSync(SCHEMA, 'utf8');
  console.log(`[db:load] Loading ${path.relative(process.cwd(), SCHEMA)} into ${config.db.database} on ${config.db.host}:${config.db.port}`);

  // The file is plain SQL with no bind parameters and its own BEGIN/COMMIT, so one
  // simple-protocol call runs it exactly as psql -f would.
  await pool.query(sql);

  const { rows: [{ server_version: version }] } = await pool.query('SHOW server_version');
  const { rows: [{ tables }] } = await pool.query(
    "SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'");
  const { rows: [{ columns }] } = await pool.query(
    "SELECT count(*)::int AS columns FROM information_schema.columns WHERE table_schema = 'public'");
  const { rows: counts } = await pool.query(`
    SELECT 'field_entry' AS t, count(*)::int AS n FROM field_entry
    UNION ALL SELECT 'result_baseline', count(*)::int FROM result_baseline
    UNION ALL SELECT 'metric_type', count(*)::int FROM metric_type
    UNION ALL SELECT 'focus_area', count(*)::int FROM focus_area`);

  console.log(`[db:load] PostgreSQL ${version}`);
  console.log(`[db:load] ${tables} tables, ${columns} columns`);
  for (const { t, n } of counts) console.log(`[db:load]   ${t}: ${n} rows`);
  console.log('[db:load] Done.');
}

main()
  .catch((err) => {
    console.error('[db:load] Failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
