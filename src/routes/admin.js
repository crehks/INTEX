// Admin site: staff sign-in/sign-out, the dashboard, and role-gated placeholders for
// features built in later passes. Every page under /admin except the sign-in page
// needs a signed-in user (requireLogin); some also need a minimum role (requireRole).
// CSRF is checked app-wide (app.js) on every POST, including sign-in and sign-out.
const express = require('express');
const queries = require('../db');
const { verifyPassword } = require('../password');
const { requireLogin, requireRole, safeReturnPath } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const { isUuid } = require('../fieldEntry');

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

// ---------- Review queue (editor and admin) ----------
// Only approved entries count on the public site (Q1 reads review_status = 'approved'),
// so this page is the gate between a field worker's phone and the Home page numbers.

// One-time messages after approve/return. Post/redirect/get: the action redirects back to
// the queue and the message rides in the session, so a reload never repeats the action.
function setFlash(req, kind, message) { req.session.flash = { kind, message }; }
function takeFlash(req) { const f = req.session.flash || null; delete req.session.flash; return f; }

// The schema's CHECK field_entry_ck2 (reviewed_by <> recorded_by) is the real rule; the
// database refuses the update and we turn that error into a sentence, never a stack trace.
const isOwnEntryViolation = (err) => err && err.code === '23514' && err.constraint === 'field_entry_ck2';
const OWN_ENTRY_MESSAGE = 'You recorded this entry, so another editor or admin has to review it. Nothing was changed.';

router.get('/admin/review', requireRole('editor'), async (req, res, next) => {
  try {
    const [entries, metrics, consents] = await Promise.all([
      queries.run('q10'), // Q10: pending entries, oldest first
      queries.run('app-review-metrics'),
      queries.run('app-review-consents'),
    ]);
    // Attach each entry's metric values and consent rows (two small queries plus a
    // grouping here, instead of one wide query that repeats every entry per metric).
    const byEntry = (rows) => rows.reduce((map, r) => {
      (map[r.entry_id] = map[r.entry_id] || []).push(r);
      return map;
    }, {});
    const metricMap = byEntry(metrics);
    const consentMap = byEntry(consents);
    const queue = entries.map((e) => ({ ...e, metrics: metricMap[e.entry_id] || [], consents: consentMap[e.entry_id] || [] }));
    res.render('admin/review', {
      layout: 'layouts/admin', title: 'Review queue', queue, flash: takeFlash(req),
    });
  } catch (err) {
    next(err);
  }
});

// Approve: Q11 (the update and its audit_log row in one statement). CSRF is checked
// app-wide from the hidden _csrf field in the form.
router.post('/admin/review/:id/approve', requireRole('editor'), async (req, res, next) => {
  const id = req.params.id;
  if (!isUuid(id)) { setFlash(req, 'error', 'That entry could not be found.'); return res.redirect('/admin/review'); }
  try {
    const rows = await queries.run('q11', [id, req.user.user_id]);
    // No row back = missing, or someone else already reviewed it (two reviewers at once).
    if (rows.length) setFlash(req, 'ok', 'Entry approved. It now counts toward the public results.');
    else setFlash(req, 'error', 'That entry was already reviewed by someone else, or no longer exists. Nothing was changed.');
  } catch (err) {
    if (!isOwnEntryViolation(err)) return next(err);
    setFlash(req, 'error', OWN_ENTRY_MESSAGE);
  }
  return res.redirect('/admin/review');
});

// Return (reject) with a note the field worker will see on their phone.
router.post('/admin/review/:id/reject', requireRole('editor'), async (req, res, next) => {
  const id = req.params.id;
  const note = typeof req.body.review_note === 'string' ? req.body.review_note.trim() : '';
  if (!isUuid(id)) { setFlash(req, 'error', 'That entry could not be found.'); return res.redirect('/admin/review'); }
  if (note.length < 5 || note.length > 500) {
    setFlash(req, 'error', 'To return an entry, write a short note (5 to 500 characters) telling the field worker what to fix.');
    return res.redirect(`/admin/review#entry-${id}`);
  }
  try {
    const rows = await queries.run('app-reject-entry', [id, req.user.user_id, note]);
    if (rows.length) setFlash(req, 'ok', 'Entry returned with your note. It will not appear on the public site.');
    else setFlash(req, 'error', 'That entry was already reviewed by someone else, or no longer exists. Nothing was changed.');
  } catch (err) {
    if (!isOwnEntryViolation(err)) return next(err);
    setFlash(req, 'error', OWN_ENTRY_MESSAGE);
  }
  return res.redirect('/admin/review');
});

router.get('/admin/export', requireRole('admin'), placeholder(
  'CRM export',
  'Download contacts and inquiries as a CSV file. Built in a later pass.',
));
router.get('/admin/users', requireRole('admin'), placeholder(
  'Staff accounts',
  'Add staff, change roles and deactivate accounts. Built in a later pass.',
));

module.exports = router;
