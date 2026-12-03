// CSV writer for the CRM export (RFC 4180), written by hand so no new library is needed. For every cell:
// 1. Formula guard: a cell starting with = + - @ (or tab/CR) gets a leading quote, so a spreadsheet shows it as text instead of running it.
// 2. Quote cells containing a comma, quote or line break, doubling inner quotes.
// 3. End every record with CRLF.
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * @param {string[]} header column titles
 * @param {Array<Array<unknown>>} rows
 * @returns {string} the whole file, header first, every record ending in CRLF
 */
function toCsv(header, rows) {
  return [header, ...rows].map((record) => record.map(cell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { toCsv, cell };
