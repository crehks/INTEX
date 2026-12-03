// CSRF protection (synchronizer token). Every state-changing request must send the session's token, as a hidden "_csrf" field or an "X-CSRF-Token" header.
// A forged form on another site can't read the token, so its POST is refused. No JavaScript needed, so the strict CSP stays intact.
const crypto = require('crypto');

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Templates call csrfToken() inside a form. The token (and session cookie) is created only on pages that have a form.
function provideToken(req, res, next) {
  res.locals.csrfToken = () => {
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('base64url');
    return req.session.csrf;
  };
  next();
}

// Constant-time comparison so timing reveals nothing about the token.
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
  // The field app expects JSON: "csrf" tells it to fetch a fresh token from /field/api/token and retry once.
  if (req.path.startsWith('/field/api/')) return res.status(403).json({ status: 'csrf', message: 'Security token expired. Fetch a new one and retry.' });
  return res.status(403).render('error', {
    title: 'Form expired',
    message: 'This form could not be sent because it was open too long or came from another site. Go back, reload the page and try again.',
  });
}

module.exports = { provideToken, verifyToken };
