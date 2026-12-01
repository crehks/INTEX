// npm run db:load: (re)creates the 35-table schema and sample data from
// db/sr&c_schema.sql, then applies the app's least-privilege role (db/app-role.sql).
//
// Run through Node and the pg driver instead of psql, so it works on any machine
// with `npm install` and does not depend on which psql version is installed.
// It connects as the schema OWNER (DB_ADMIN_USER), never as the app's login: the app
// role is deliberately unable to drop or create tables.
//
// WARNING: the schema starts with DROP TABLE IF EXISTS. Never point this at a
// database that holds real data (for example production RDS after launch).
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const config = require('../src/config');
const { sslOptions } = require('../src/integrations/db');

const SCHEMA = path.join(__dirname, '..', 'db', 'sr&c_schema.sql');
const APP_ROLE = path.join(__dirname, '..', 'db', 'app-role.sql');

const admin = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.dbAdmin.user,
  password: config.dbAdmin.password,
  ssl: sslOptions(config.db),
  max: 1,
});

// Local convenience only: if the app logs in as a different user than the owner,
// make sure that login exists and belongs to srca_web. On AWS the DBA creates the
// login by hand (its password must not pass through a script in the repo).
async function ensureLocalAppLogin() {
  if (config.db.user === config.dbAdmin.user) {
    console.log('[db:load] App and owner use the same login; skipping app login setup (set DB_ADMIN_USER to separate them).');
    return;
  }
  const client = await admin.connect();
  try {
    const name = client.escapeIdentifier(config.db.user);
    const pass = client.escapeLiteral(config.db.password);
    const { rowCount } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [config.db.user]);
    // CREATE/ALTER ROLE cannot take bind parameters, hence the escaping helpers above.
    await client.query(`${rowCount ? 'ALTER' : 'CREATE'} ROLE ${name} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT PASSWORD ${pass}`);
    await client.query(`GRANT srca_web TO ${name}`);
    console.log(`[db:load] App login "${config.db.user}" is a member of srca_web.`);
  } finally {
    client.release();
  }
}

async function main() {
  if (config.isProduction) {
    console.error('[db:load] Refusing to run with NODE_ENV=production: the script drops every table.');
    process.exit(1);
  }

  console.log(`[db:load] Loading ${path.relative(process.cwd(), SCHEMA)} into ${config.db.database} on ${config.db.host}:${config.db.port} as ${config.dbAdmin.user}`);
  // Both files are plain SQL with no bind parameters, so one simple-protocol call each
  // runs them exactly as psql -f would.
  await admin.query(fs.readFileSync(SCHEMA, 'utf8'));
  await admin.query(fs.readFileSync(APP_ROLE, 'utf8'));
  console.log(`[db:load] Applied ${path.relative(process.cwd(), APP_ROLE)} (role srca_web).`);
  await ensureLocalAppLogin();

  const { rows: [{ server_version: version }] } = await admin.query('SHOW server_version');
  const { rows: [{ tables }] } = await admin.query(
    "SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'");
  const { rows: [{ columns }] } = await admin.query(
    "SELECT count(*)::int AS columns FROM information_schema.columns WHERE table_schema = 'public'");
  const { rows: counts } = await admin.query(`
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
  .finally(() => admin.end());
