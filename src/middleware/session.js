// Sessions: express-session, the library and pattern IS 403 used in class
// (req.session values, req.session.destroy() on logout).
//
// What is stored: req.session.userId, req.session.mfaPassed and req.session.csrf.
// Nothing else. Role, name and is_active are re-read from app_user on every
// authenticated request (middleware/auth.js), so a deactivated or demoted user is cut
// off on their very next click instead of when the cookie expires. That costs one
// indexed primary-key lookup per staff request, which is cheap; caching the role in the
// session would save it but reopen the "still logged in after being deactivated" gap.
//
// Store: express-session's default MemoryStore. Sessions live in this Node process's
// memory, so (a) a restart signs everyone out and (b) with more than one Beanstalk
// instance the ALB must use sticky sessions (stickiness on the target group), or a
// staff member bounces between a signed-in and a signed-out instance. Documented in
// HANDOFF.md as a deployment requirement. express-session prints a warning about
// MemoryStore when NODE_ENV=production; that warning is expected for this setup.
//
// Cookies (IS 403 "the app uses cookies"): "srca.sid" is a
// signed, random session id; the values above stay on the server.
//   httpOnly  - page scripts cannot read it, so an XSS bug cannot steal the session
//   sameSite  - "lax": not sent on cross-site POSTs (a second layer under the CSRF token)
//   secure    - production only: HTTPS-only (localhost has no HTTPS). The ALB ends TLS
//               and trust proxy = 1 (app.js) lets Express see the original https request.
const session = require('express-session');
const config = require('../config');
const fieldOwnerCookie = 'srca.fieldOwner';
const fieldCookieOptions = (req) => ({ path: '/field', sameSite: 'lax', secure: req.secure });
// The hint outlives the 8 h session on purpose: a field worker can be out of signal for
// days, and photo drafts must stay visible to their owner meanwhile. It authorizes nothing.
const FIELD_OWNER_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

module.exports = session({
  name: 'srca.sid',
  secret: config.sessionSecret, // signs the session id; a tampered id is ignored
  resave: false, // don't rewrite an unchanged session on every request
  // No session (and no cookie) until something is stored in it, so a visitor who only
  // reads public pages never gets a cookie. The login form's CSRF token is the first
  // thing stored for staff.
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: 8 * 60 * 60 * 1000, // one working day; staff sign in again the next morning
  },
});

// An offline UI hint for this browser profile (14 days, renewed at every sign-in). The
// signed session (8 h, unchanged) still authorizes all server requests and sync. The
// hint is cleared on sign-out; a different account signing in replaces it.
module.exports.setFieldOwner = (req, res, userId) => {
  res.cookie(fieldOwnerCookie, String(userId), {
    ...fieldCookieOptions(req),
    maxAge: FIELD_OWNER_MAX_AGE_MS,
  });
};

module.exports.clearFieldOwner = (req, res) => {
  res.clearCookie(fieldOwnerCookie, fieldCookieOptions(req));
};
