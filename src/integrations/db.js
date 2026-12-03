// PostgreSQL connection: one small shared pool per instance so RDS isn't flooded. No stub on purpose; locally the app uses a real PostgreSQL loaded from db/sr&c_schema.sql.
const fs = require('fs');
const { Pool, types } = require('pg');
const config = require('../config');

// TLS to the database. With the RDS CA bundle (DB_SSL_CA_PATH) the certificate is verified. Without it, DB_SSL=true still encrypts but trusts any certificate (fallback so a missing bundle can't take the site down).
function sslOptions(db) {
  if (!db.ssl) return false;
  if (db.sslCaPath) return { ca: fs.readFileSync(db.sslCaPath, 'utf8'), rejectUnauthorized: true };
  return { rejectUnauthorized: false };
}

// Return DATE columns as 'YYYY-MM-DD' strings; JavaScript Dates would shift "as of" dates by a day across time zones.
types.setTypeParser(1082, (value) => value);

const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  ssl: sslOptions(config.db),
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// An idle client can error if the database restarts; log it instead of crashing the process.
pool.on('error', (err) => console.error('[db] idle client error:', err.message));

/**
 * Run one parameterized statement. Values are always passed separately from the SQL
 * text ($1, $2 ...), never concatenated in, which is what prevents SQL injection.
 * @param {string} text  SQL with $n placeholders
 * @param {Array} [params]
 */
function query(text, params = []) {
  return pool.query(text, params);
}

/**
 * Run several statements as one unit (all succeed or none do). Q11 and Q16 are two
 * statements each (the change plus its audit row); the audit row must never exist
 * without the change, or the reverse.
 * @param {(client: import('pg').PoolClient) => Promise<any>} work
 */
async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction, sslOptions };
