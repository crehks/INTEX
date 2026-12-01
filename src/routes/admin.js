// Admin site: staff sign-in/sign-out, the dashboard, and role-gated placeholders for
// features built in later passes. Every page under /admin except the sign-in page
// needs a signed-in user (requireLogin); some also need a minimum role (requireRole).
// CSRF is checked app-wide (app.js) on every POST, including sign-in and sign-out.
const express = require('express');
const queries = require('../db');
const { verifyPassword } = require('../password');
const { requireLogin, requireRole, safeReturnPath } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// One message for every sign-in failure (unknown email, wrong password, deactivated
// account), so the form never reveals which emails have accounts.
const GENERIC_FAILURE = 'That email and password do not match an active staff account. Check both and try again.';

// Failed sign-ins always take at least this long, plus a little random jitter. scrypt
// already makes both paths slow, but padding to a floor hides the smaller timing
// differences (a database miss is faster than a hit) and slows guessing a bit more.
const FAILURE_FLOOR_MS = 600;
function padFailure(startedAt) {
  const wait = FAILURE_FLOOR_MS + Math.floor(Math.random() * 200) - (Date.now() - startedAt);
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, wait)));
}

const loginView = (overrides) => ({
  layout: 'layouts/admin',
  title: 'Staff sign in',
  email: '',
  next: '/admin',
  error: null,
  notice: null,
  ...overrides,
});

// ---------- Sign in ----------

router.get('/admin/login', (req, res) => {
  const next = safeReturnPath(req.query.next);
  // Already signed in: skip the form. (A deactivated user is caught by requireLogin there.)
  if (req.session.userId && req.session.mfaPassed) return res.redirect(next);
  const notice = req.query.signedout === '1' ? 'You are signed out.' : null;
  return res.render('admin/login', loginView({ next, notice }));
});

router.post('/admin/login', loginLimiter, async (req, res, next) => {
  const startedAt = Date.now();
  const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const returnTo = safeReturnPath(req.body.next);

  try {
    // Over-long input is refused without a database call (254 = the email column's
    // size); scrypt still runs below so the timing matches every other failure.
    const looksValid = email.length > 0 && email.length <= 254 && password.length > 0 && password.length <= 1024;
    const [user] = looksValid ? await queries.run('app-login-user', [email]) : [];
    // verifyPassword runs scrypt even when there is no user (against a dummy hash).
    const passwordOk = await verifyPassword(password, user && user.password_hash);

    if (!user || !passwordOk) {
      await padFailure(startedAt);
      return res.status(401).render('admin/login', loginView({ email, next: returnTo, error: GENERIC_FAILURE }));
    }

    // New session id on sign-in, so a session id planted or seen before sign-in
    // (session fixation) is worthless afterwards. Old values, including the old CSRF
    // token, are discarded; the next form gets a fresh token.
    req.session.regenerate((regenErr) => {
      if (regenErr) return next(regenErr);
      req.session.userId = user.user_id;

      // ===================== MFA HOOK (TOTP, Thursday) =====================
      // The password is correct. When app_user.mfa_enabled_at is set, the TOTP step
      // goes HERE, before the session is marked as fully signed in:
      //   if (user.mfa_enabled_at) {
      //     req.session.mfaPassed = false;            // requireLogin keeps refusing
      //     return req.session.save(() => res.redirect(
      //       `/admin/login/totp?next=${encodeURIComponent(returnTo)}`));
      //   }
      // The TOTP route then checks the code against the decrypted mfa_secret_enc and
      // only then sets mfaPassed = true. Until it exists, password alone signs in.
      // =====================================================================
      req.session.mfaPassed = true;

      // Save before redirecting so the next request already sees the signed-in session.
      return req.session.save((saveErr) => (saveErr ? next(saveErr) : res.redirect(returnTo)));
    });
  } catch (err) {
    return next(err);
  }
});

// ---------- Sign out ----------
// A POST (with the CSRF token, checked app-wide) rather than a link, so another site
// cannot sign staff out by embedding /admin/logout in an image or link.
router.post('/admin/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    // Remove the browser's cookie too; the server-side session is already gone.
    res.clearCookie('srca.sid', { httpOnly: true, sameSite: 'lax', secure: req.secure });
    return res.redirect('/admin/login?signedout=1');
  });
});

// ---------- Everything else under /admin needs a signed-in user ----------
// Registered after the sign-in/sign-out routes so those stay reachable. Unknown
// /admin/* URLs also hit this first, so a signed-out visitor cannot probe which admin
// pages exist.
router.use('/admin', requireLogin);

// Dashboard. The IS 403 "meaningful metric for logged-in users": live counts from the
// database, each tied to the job a reviewer does next.
router.get('/admin', async (req, res, next) => {
  try {
    const [pendingRows, overdueRows, [approved]] = await Promise.all([
      queries.run('q10'), // Q10 review queue: entries waiting for review
      queries.run('q08'), // Q8: inquiries with no staff reply after 5 business days
      queries.run('app-approved-this-month'),
    ]);
    res.render('admin/dashboard', {
      layout: 'layouts/admin',
      title: 'Dashboard',
      metrics: {
        pendingReview: pendingRows.length,
        overdueInquiries: overdueRows.length,
        approvedThisMonth: approved.approved,
      },
      countedAt: new Date(),
    });
  } catch (err) {
    next(err);
  }
});

// Placeholders for later passes, already behind their final role rules so the rules
// can be tested now. Each renders the shared admin placeholder.
const placeholder = (title, intro) => (req, res) => res.render('admin/placeholder', {
  layout: 'layouts/admin', title, intro,
});

router.get('/admin/review', requireRole('editor'), placeholder(
  'Review queue',
  'Approve or return field entries recorded by field staff. Built in the next pass.',
));
router.get('/admin/export', requireRole('admin'), placeholder(
  'CRM export',
  'Download contacts and inquiries as a CSV file. Built in a later pass.',
));
router.get('/admin/users', requireRole('admin'), placeholder(
  'Staff accounts',
  'Add staff, change roles and deactivate accounts. Built in a later pass.',
));

module.exports = router;
