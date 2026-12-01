// "Is the database simply not reachable?" Used by pages that read data, so that with no
// database (local testing before it is set up, or an outage) they show a plain note
// instead of the generic error page. Any OTHER error (a bug, a bad query) still goes to
// the error handler, so real problems are never hidden.
const UNREACHABLE = new Set([
  'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'EHOSTUNREACH', 'EAI_AGAIN',
  '28P01', // wrong database password
  '28000', // login not allowed
  '3D000', // database does not exist
  '57P03', // database is starting up
]);

function isDbDown(err) {
  if (!err) return false;
  if (UNREACHABLE.has(err.code)) return true;
  // pg reports a connect timeout without a code.
  return /timeout exceeded when trying to connect|Connection terminated/i.test(err.message || '');
}

const DB_DOWN_MESSAGE = 'The database is not connected, so this can\'t load yet. Everything else on the page works; data appears once the database is up.';

module.exports = { isDbDown, DB_DOWN_MESSAGE };
