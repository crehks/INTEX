// "Is the database simply not reachable?" Pages that read data show a plain note in that case; any other error still reaches the error handler so real bugs aren't hidden.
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
