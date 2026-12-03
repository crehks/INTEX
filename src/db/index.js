// Query loader. SQL lives in .sql files (src/db/queries/), one query per file, so routes never build SQL strings.
// Files load once at startup, so a missing file fails immediately instead of on the first request.
const fs = require('fs');
const path = require('path');
const db = require('../integrations/db');

const QUERY_DIR = path.join(__dirname, 'queries');

// Split a file into statements on a semicolon at the end of a line (pg runs one statement per call). Comment lines are removed first.
function toStatements(sql) {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// File name becomes the key: "q01-home-results.sql" -> "q01", "app-focus-areas.sql" -> "app-focus-areas".
const queries = {};
for (const file of fs.readdirSync(QUERY_DIR).filter((f) => f.endsWith('.sql'))) {
  const key = file.startsWith('q') ? file.slice(0, 3) : file.replace(/\.sql$/, '');
  queries[key] = toStatements(fs.readFileSync(path.join(QUERY_DIR, file), 'utf8'));
}

/**
 * Run a named query with bind parameters and return its rows.
 * One-statement queries run directly; multi-statement ones (Q11, Q16) run in a
 * transaction with the same parameters, so the change and its audit row commit together.
 * @param {string} name  e.g. "q01" or "app-focus-areas"
 * @param {Array} [params]
 * @returns {Promise<object[]>} rows of the first statement that returns rows
 */
async function run(name, params = []) {
  const statements = queries[name];
  if (!statements) throw new Error(`Unknown query "${name}"`);

  if (statements.length === 1) {
    const { rows } = await db.query(statements[0], params);
    return rows;
  }

  return db.withTransaction(async (client) => {
    let firstRows = null;
    for (const text of statements) {
      // Each statement gets only the parameters it references; Postgres rejects an unused bind value.
      const highest = Math.max(0, ...[...text.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
      const { rows } = await client.query(text, params.slice(0, highest));
      if (firstRows === null && rows.length) firstRows = rows;
    }
    return firstRows || [];
  });
}

/**
 * Run a one-statement named query on a client the caller already holds inside
 * db.withTransaction, and return the full pg result (rows AND rowCount). The field sync
 * needs this: Q9, the metric rows and the consent rows must commit or roll back together,
 * and rowCount is how it learns whether Q9 changed anything (0 = a retry or an older copy).
 * @param {import('pg').PoolClient} client
 * @param {string} name
 * @param {Array} [params]
 */
async function runOn(client, name, params = []) {
  const statements = queries[name];
  if (!statements) throw new Error(`Unknown query "${name}"`);
  if (statements.length !== 1) throw new Error(`Query "${name}" must be one statement to run on a client`);
  return client.query(statements[0], params);
}

module.exports = { run, runOn, withTransaction: db.withTransaction, names: Object.keys(queries) };
