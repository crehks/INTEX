// npm run db:dev-passwords: give the seed staff accounts a real scrypt password hash for LOCAL testing.
// The seed rows have placeholder hashes, so nobody can sign in after `npm run db:load`. Rather than commit a known password, each developer passes
// theirs in DEV_SEED_PASSWORD; it is never written to a file or printed.
// Usage (PowerShell): $env:DEV_SEED_PASSWORD = Read-Host "Dev password"; npm run db:dev-passwords; Remove-Item Env:DEV_SEED_PASSWORD
// Connects as the schema owner (the app login can't UPDATE app_user), refuses to run in production, and only touches @srca.example seed accounts.
const { Pool } = require('pg');
const config = require('../src/config');
const { sslOptions } = require('../src/integrations/db');
const { hashPassword } = require('../src/password');

const SEED_DOMAIN = '%@srca.example';
const MIN_LENGTH = 12;

async function main() {
  if (config.isProduction) {
    throw new Error('Refusing to run with NODE_ENV=production: dev passwords are for local databases only.');
  }
  const password = process.env.DEV_SEED_PASSWORD;
  if (!password || password.length < MIN_LENGTH) {
    throw new Error(`Set DEV_SEED_PASSWORD (at least ${MIN_LENGTH} characters) in this shell first. See the usage note at the top of this file.`);
  }

  const admin = new Pool({
    host: config.db.host,
    port: config.db.port,
    database: config.db.database,
    user: config.dbAdmin.user,
    password: config.dbAdmin.password,
    ssl: sslOptions(config.db),
    max: 1,
  });

  try {
    const { rows } = await admin.query(
      'SELECT user_id, email, role FROM app_user WHERE email LIKE $1 ORDER BY user_id', [SEED_DOMAIN]);
    for (const user of rows) {
      // A separate hash per account, each with its own random salt.
      const hash = await hashPassword(password);
      await admin.query('UPDATE app_user SET password_hash = $1 WHERE user_id = $2', [hash, user.user_id]);
      console.log(`[dev-passwords] ${user.email} (${user.role}) updated`);
    }
    console.log(`[dev-passwords] ${rows.length} seed account(s) now accept DEV_SEED_PASSWORD. The password itself was not printed or saved.`);
  } finally {
    await admin.end();
  }
}

main().catch((err) => {
  console.error('[dev-passwords] Failed:', err.message);
  process.exitCode = 1;
});
