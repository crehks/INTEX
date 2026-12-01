// CSRF protection (synchronizer token). Each session gets one random token; every
// state-changing request must send it back, either as a hidden form field "_csrf" or,
// for the field app's JSON sync, an "X-CSRF-Token" header. A forged form on another
// site cannot read the token, so its POST is refused. No JavaScript is needed for
// ordinary forms, which keeps the strict CSP (no inline scripts) intact.
const crypto = require('crypto');

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Templates call csrfToken() inside a form. The token (and therefore the session
// cookie) is created lazily, only on pages that actually contain a form.
function provideToken(req, res, next) {
  res.locals.csrfToken = () => {
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('base64url');
    return req.session.csrf;
  };
  next();
}

// Constant-time comparison so response timing reveals nothing about the token.
function tokensMatch(expected, received) {
  if (typeof expected !== 'string' || typeof received !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verifyToken(req, res, next) {
  if (!UNSAFE.has(req.method)) return next();
  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (tokensMatch(req.session && req.session.csrf, sent)) return next();
  // The field app's fetch() reads JSON, not an HTML page; "csrf" tells it to fetch a
  // fresh token from /field/api/token and retry once.
  if (req.path.startsWith('/field/api/')) return res.status(403).json({ status: 'csrf', message: 'Security token expired. Fetch a new one and retry.' });
  return res.status(403).render('error', {
    title: 'Form expired',
    message: 'This form could not be sent because it was open too long or came from another site. Go back, reload the page and try again.',
  });
}

module.exports = { provideToken, verifyToken };
