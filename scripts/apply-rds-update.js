// Applies db/migrations/2026-12-03-delete-and-archive.sql, then re-runs db/app-role.sql, on the database named by the DB_* variables.
// Run it as the schema owner: set DB_HOST, DB_PORT, DB_NAME, DB_SSL, DB_ADMIN_USER and DB_ADMIN_PASSWORD in your PowerShell window first.
// Both files are safe to run again. It does not touch any data. [extra, not from class: helper script, delete after use]
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const config = require('../src/config');
const { sslOptions } = require('../src/integrations/db');

async function main() {
  const client = new Client({
    host: config.db.host, port: config.db.port, database: config.db.database,
    user: config.dbAdmin.user, password: config.dbAdmin.password, ssl: sslOptions(config.db),
  });
  await client.connect();
  console.log(`Connected to ${config.db.database} on ${config.db.host} as ${config.dbAdmin.user}`);
  for (const file of ['migrations/2026-12-03-delete-and-archive.sql', 'app-role.sql']) {
    await client.query(fs.readFileSync(path.join(__dirname, '..', 'db', file), 'utf8'));
    console.log(`Applied db/${file}`);
  }
  const { rows } = await client.query(`SELECT
    has_table_privilege('srca_web', 'inquiry', 'DELETE') AS inquiry_delete,
    has_table_privilege('srca_web', 'content_item', 'DELETE') AS content_delete,
    has_column_privilege('srca_web', 'content_item', 'archived_at', 'UPDATE') AS archive,
    has_column_privilege('srca_web', 'inquiry', 'closed_at', 'UPDATE') AS close`);
  console.log(rows[0]);
  await client.end();
}
main().catch((err) => { console.error('FAILED:', err.message); process.exit(1); });
