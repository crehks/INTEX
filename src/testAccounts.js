// Test accounts that sign in WITHOUT the database (Cameron, 2026-12-01), so the team can
// click through the staff site and the field app while the database is not up yet.
//
// Safety:
//  - Switched on only when TEST_LOGIN_PASSWORD is set in .env AND NODE_ENV is not
//    production (src/config.js). On the AWS site they simply do not exist.
//  - The password is never in the code or in git; everyone keeps it in their own .env.
//  - Ids are negative, so a test account can never be mistaken for a real app_user row.
//    Test accounts are for LOOKING AROUND: anything that would save to the database
//    (approve/return, field sync) is refused with a plain message (routes check isTest).
const crypto = require('crypto');
const config = require('./config');

const ACCOUNTS = [
  { user_id: -1, email: 'test.admin@srca.test', display_name: 'Test Admin', role: 'admin' },
  { user_id: -2, email: 'test.editor@srca.test', display_name: 'Test Editor', role: 'editor' },
  { user_id: -3, email: 'test.field@srca.test', display_name: 'Test Field Worker', role: 'viewer' },
].map((a) => Object.freeze({ ...a, is_active: true, isTest: true }));

const enabled = () => config.testLogin.enabled;

/** True when this email belongs to a test account (whether or not they are switched on). */
const isTestEmail = (email) => ACCOUNTS.some((a) => a.email === String(email).trim().toLowerCase());

/**
 * The test account for this email and password, or null. Compared in constant time
 * (hashes of equal length), so the check leaks nothing through timing.
 */
function signIn(email, password) {
  if (!enabled()) return null;
  const account = ACCOUNTS.find((a) => a.email === String(email).trim().toLowerCase());
  if (!account) return null;
  const given = crypto.createHash('sha256').update(String(password)).digest();
  const wanted = crypto.createHash('sha256').update(config.testLogin.password).digest();
  return crypto.timingSafeEqual(given, wanted) ? account : null;
}

/** The test account behind a session's user id, or null (also null when switched off). */
const byId = (id) => (enabled() ? ACCOUNTS.find((a) => a.user_id === id) || null : null);

/** Emails to list on the sign-in page while test accounts are on (never the password). */
const listed = () => (enabled() ? ACCOUNTS.map(({ email, role, display_name }) => ({ email, role, display_name })) : []);

module.exports = { signIn, byId, listed, enabled, isTestEmail };
