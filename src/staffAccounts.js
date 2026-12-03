// Helpers for the Staff accounts page: temporary passwords and the checks on what an admin or a staff member types.
const crypto = require('crypto');

const ROLES = [
  { code: 'viewer', label: 'Viewer (field staff)', blurb: 'Records field entries and sees the dashboard.' },
  { code: 'editor', label: 'Editor', blurb: 'Also reviews entries, handles inquiries and the CRM, and publishes updates.' },
  { code: 'admin', label: 'Admin', blurb: 'Also exports the CRM and manages staff accounts.' },
];
const roleLabel = (code) => (ROLES.find((r) => r.code === code) || { label: code }).label;

const MIN_PASSWORD = 12;
const MAX_PASSWORD = 1024;

// No 0/O, 1/l/I: a temporary password is read aloud or typed from a message, so look-alike characters cause lockouts.
const TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A random 16-character temporary password. crypto.randomInt avoids the bias of "random byte % length". */
function makeTempPassword() {
  let out = '';
  for (let i = 0; i < 16; i += 1) out += TEMP_ALPHABET[crypto.randomInt(TEMP_ALPHABET.length)];
  return out;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Read and check the add-staff form. Returns the cleaned values and one message per bad field. */
function readNewStaff(body) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const name = typeof body.display_name === 'string' ? body.display_name.trim() : '';
  const role = typeof body.role === 'string' ? body.role : '';
  const errors = {};
  if (!email) errors.email = 'Enter their email address.';
  else if (email.length > 254 || !EMAIL_PATTERN.test(email)) errors.email = 'That does not look like an email address.';
  if (!name) errors.display_name = 'Enter their name.';
  else if (name.length > 120) errors.display_name = 'Keep the name under 120 characters.';
  if (!ROLES.some((r) => r.code === role)) errors.role = 'Choose a role.';
  return { values: { email, display_name: name, role }, errors };
}

/** Read and check the edit form (name and role only; the email is fixed once an account exists). */
function readStaffEdit(body) {
  const { values, errors } = readNewStaff({ ...body, email: 'x@x.xx' });
  delete errors.email;
  return { values: { display_name: values.display_name, role: values.role }, errors };
}

/** Check a new password someone chose for themselves. Returns a message, or '' when it is fine. */
function passwordProblem(password, confirm, current) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password.length > MAX_PASSWORD) return 'That password is too long.';
  if (password !== confirm) return 'The two new passwords do not match.';
  if (password === current) return 'Choose a password different from your current one.';
  return '';
}

module.exports = { ROLES, roleLabel, makeTempPassword, readNewStaff, readStaffEdit, passwordProblem, MIN_PASSWORD };
