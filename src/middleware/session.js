// Sessions: signed cookie sessions (cookie-session).
//
// Why a signed cookie instead of a Postgres session store: Beanstalk runs several
// instances behind the load balancer, so the session must not live in one instance's
// memory. A signed cookie travels with every request, so any instance can read it, and
// it needs no extra table outside the 35-table ERD. Trade-off: the server cannot revoke
// a cookie before it expires, so the cookie holds only small, non-secret values
// (userId, role, mfaPassed, csrf) and expires after 8 hours.
//
// Cookies (IS 403 "the app uses cookies"): this is where the app sets its cookie,
// "srca.sid" (plus its signature, "srca.sid.sig"). It is set only once something is
// stored in the session, so a visitor who only reads public pages gets no cookie.
//   httpOnly  - page scripts cannot read it, so an XSS bug cannot steal the session
//   sameSite  - "lax": not sent on cross-site POSTs (a second layer under the CSRF token)
//   secure    - production only: HTTPS-only (localhost has no HTTPS). The ALB ends TLS
//               and trust proxy = 1 lets Express see the original https request.
// The interface middleware/auth.js expects is unchanged: req.session.userId,
// req.session.role, req.session.mfaPassed.
const cookieSession = require('cookie-session');
const config = require('../config');

module.exports = cookieSession({
  name: 'srca.sid',
  keys: [config.sessionSecret], // signs the cookie; a tampered cookie is ignored
  httpOnly: true,
  sameSite: 'lax',
  secure: config.isProduction,
  maxAge: 8 * 60 * 60 * 1000, // one working day
});
