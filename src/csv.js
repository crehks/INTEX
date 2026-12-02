// CSV writer for the CRM export (RFC 4180), written by hand so no new library is needed.
//
// Rules applied to every cell:
//  1. Formula guard. Excel and Sheets run a cell that starts with = + - or @ as a formula,
//     so a contact who typed "=HYPERLINK(...)" as their name could attack whoever opens
//     the file. A single quote is put in front, which makes the spreadsheet show the text
//     as text. (A tab or carriage return at the start is guarded too: some spreadsheets
//     strip them and then read the formula.)
//  2. RFC 4180 quoting. A cell containing a comma, a double quote, or a line break is
//     wrapped in double quotes, and any double quote inside it is doubled.
//  3. Records end with CRLF, as RFC 4180 specifies.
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
