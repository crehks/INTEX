// PostgreSQL connection. One shared pool per app instance: Beanstalk runs several
// instances behind the load balancer, and each keeps a small pool so RDS is not
// flooded with connections. There is no stub here on purpose: locally the app talks
// to a real PostgreSQL 16 (Docker) loaded with db/sr&c_schema.sql, so every number
// on screen comes from the same SQL that will run on RDS.
const fs = require('fs');
const { Pool, types } = require('pg');
const config = require('../config');

// TLS to the database. With the RDS CA bundle (DB_SSL_CA_PATH) the certificate is
// verified, which also blocks a man-in-the-middle. Without it, DB_SSL=true still
// encrypts but trusts any certificate (kept as a fallback so a missing bundle cannot
// take the site down). Local Docker has no TLS at all (DB_SSL=false).
function sslOptions(db) {
  if (!db.ssl) return false;
  if (db.sslCaPath) return { ca: fs.readFileSync(db.sslCaPath, 'utf8'), rejectUnauthorized: true };
  return { rejectUnauthorized: false };
}

// Return DATE columns as plain 'YYYY-MM-DD' strings. By default pg turns them into
// JavaScript Dates at local midnight, which shifts "as of" dates by a day whenever
// the server's time zone differs from the reader's (Honiara is UTC+11).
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

// An idle client can error if the database restarts. Log it instead of letting the
// unhandled 'error' event crash the whole process.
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
