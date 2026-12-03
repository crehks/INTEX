// Admin site: staff sign-in/sign-out, the dashboard, and role-gated placeholders for
// features built in later passes. Every page under /admin except the sign-in page
// needs a signed-in user (requireLogin); some also need a minimum role (requireRole).
// CSRF is checked app-wide (app.js) on every POST, including sign-in and sign-out.
const express = require('express');
const queries = require('../db');
const { verifyPassword } = require('../password');
const { requireLogin, requireRole, hasRole, safeReturnPath } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const { isUuid } = require('../fieldEntry');
const { sendPhoto } = require('../fieldPhoto');
const { setFieldOwner, clearFieldOwner } = require('../middleware/session');
const testAccounts = require('../testAccounts');
const { ACCESS } = require('../access');
const { isDbDown, DB_DOWN_MESSAGE } = require('../dbDown');
const { sendEmail } = require('../integrations/mail');
const { toCsv } = require('../csv');
const config = require('../config');
const ai = require('../integrations/ai');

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

// One sign-in page for office staff and field staff (design notes 2026-12-01). `next` is
// empty unless a page sent the person here (e.g. /field when their session expired);
// empty means "go where this role works": field staff (viewer) to the field app,
// editors and admins to the dashboard. Chosen by role, never by a box the user ticks.
const loginView = (overrides) => ({
  layout: 'layouts/admin',
  title: 'Sign in',
  email: '',
  next: '',
  error: null,
  notice: null,
  testLogins: testAccounts.listed(), // empty unless local test accounts are on
  ...overrides,
});
const homeFor = (role) => (role === 'viewer' ? '/field' : '/admin');
const askedReturn = (value) => (typeof value === 'string' && value !== '' ? safeReturnPath(value) : '');

// Short address for staff to remember or bookmark.
router.get('/login', (req, res) => res.redirect('/admin/login'));

// ---------- Sign in ----------

router.get('/admin/login', (req, res) => {
  const next = askedReturn(req.query.next);
  // Already signed in: skip the form. (A deactivated user is caught by requireLogin there.)
  if (req.session.userId && req.session.mfaPassed) return res.redirect(next || '/admin');
  const notice = req.query.signedout === '1' ? 'You are signed out.' : null;
  return res.render('admin/login', loginView({ next, notice }));
});

router.post('/admin/login', loginLimiter, async (req, res, next) => {
  const startedAt = Date.now();
  const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const returnTo = askedReturn(req.body.next);

  try {
    // Over-long input is refused without a database call (254 = the email column's
    // size); scrypt still runs below so the timing matches every other failure.
    const looksValid = email.length > 0 && email.length <= 254 && password.length > 0 && password.length <= 1024;

    // Local test accounts first (src/testAccounts.js): no database involved. A test
    // email never falls through to the database, so the two can't be confused.
    const testUser = looksValid ? testAccounts.signIn(email, password) : null;
    let user = testUser;
    let passwordOk = Boolean(testUser);
    if (!testUser) {
      let found = [];
      if (looksValid && !testAccounts.isTestEmail(email)) {
        try {
          found = await queries.run('app-login-user', [email]);
        } catch (err) {
          if (!isDbDown(err)) throw err;
          // No database: say so plainly instead of a generic error page.
          console.error('[login] database not reachable:', err.message);
          return res.status(503).render('admin/login', loginView({
            email, next: returnTo,
            error: testAccounts.enabled()
              ? 'The database is not connected, so staff accounts can\'t sign in right now. Use one of the test accounts listed below.'
              : 'The database is not connected, so nobody can sign in right now. Try again once it is up.',
          }));
        }
      }
      [user] = found;
      // verifyPassword runs scrypt even when there is no user (against a dummy hash).
      passwordOk = await verifyPassword(password, user && user.password_hash);
    }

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
      // Marks a local test account, so requireLogin never looks it up in the database.
      if (user.isTest) req.session.testAccount = true;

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
      return req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        if (user.isTest) clearFieldOwner(req, res);
        else setFieldOwner(req, res, user.user_id);
        return res.redirect(returnTo || homeFor(user.role));
      });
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
    clearFieldOwner(req, res);
    return res.redirect('/admin/login?signedout=1');
  });
});

// ---------- Everything else under /admin needs a signed-in user ----------
// Registered after the sign-in/sign-out routes so those stay reachable. Unknown
// /admin/* URLs also hit this first, so a signed-out visitor cannot probe which admin
// pages exist.
router.use('/admin', requireLogin);

// Staff pages hold donors' and partners' personal details. Tell browsers and proxies not
// to keep them, so the Back button on a shared computer cannot reopen a page after sign-out.
// A route that sets its own Cache-Control (review queue, CSV export) simply overrides this.
router.use('/admin', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

// Sidebar counts (design notes: the number of waiting items beside each tool's name).
// Read on every staff page so the numbers are never stale; both are small queries.
// A failure only hides the counts, it never blocks the page.
router.use('/admin', async (req, res, next) => {
  try {
    // Only count what this person may open (src/access.js), so no number hints at data
    // their role can't see.
    const counts = {};
    if (hasRole(req.user, ACCESS.reviewQueue)) counts.pendingReview = (await queries.run('q10')).length;
    if (hasRole(req.user, ACCESS.inquiries)) counts.overdueInquiries = (await queries.run('q08')).length;
    res.locals.navCounts = counts;
  } catch (err) {
    console.error('[admin] sidebar counts unavailable:', err.message);
    res.locals.navCounts = {};
  }
  next();
});

// Dashboard. The IS 403 "meaningful metric for logged-in users": live counts from the
// database, each tied to the job a reviewer does next.
router.get('/admin', requireRole(ACCESS.dashboard), async (req, res, next) => {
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
    if (!isDbDown(err)) return next(err);
    // No database: the dashboard still renders, with a note instead of the counts.
    res.render('admin/dashboard', { layout: 'layouts/admin', title: 'Dashboard', metrics: null, dbDown: DB_DOWN_MESSAGE, countedAt: new Date() });
  }
});

// Test accounts (local only) have no row in app_user, so they cannot be the reviewer on
// an approval or return. Say so instead of letting the database refuse it.
function refuseTestAccount(req, res, next) {
  if (!req.user.isTest) return next();
  setFlash(req, 'error', 'Test accounts can look around but cannot approve or return entries. Sign in with a real staff account to do that.');
  return res.redirect('/admin/review');
}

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

router.get('/admin/review', requireRole(ACCESS.reviewQueue), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const view = { layout: 'layouts/admin', title: 'Review queue' };
  if (req.user.isTest) return res.render('admin/review', { ...view, queue: [], flash: takeFlash(req) });
  try {
    const [entries, metrics, consents, photos] = await Promise.all([
      queries.run('q10'), // Q10: pending entries, oldest first
      queries.run('app-review-metrics'),
      queries.run('app-review-consents'),
      queries.run('app-review-photos'),
    ]);
    // Earlier review of a now-pending entry = it was edited after that review. Optional:
    // if the audit-read grant is missing (older database), the page still works, no label.
    const prior = await queries.run('app-review-prior').catch((err) => { console.error('[review/prior]', err.message); return []; });
    const priorMap = Object.fromEntries(prior.map((r) => [r.entity_id, r]));
    // Attach the related rows without repeating each entry once per metric/person.
    const byEntry = (rows) => rows.reduce((map, r) => {
      (map[r.entry_id] = map[r.entry_id] || []).push(r);
      return map;
    }, {});
    const metricMap = byEntry(metrics);
    const consentMap = byEntry(consents);
    const photoMap = byEntry(photos);
    const queue = entries.map((e) => ({
      ...e,
      prior: priorMap[e.entry_id] || null,
      metrics: metricMap[e.entry_id] || [],
      consents: consentMap[e.entry_id] || [],
      photos: photoMap[e.entry_id] || [],
    }));
    res.render('admin/review', { ...view, queue, flash: takeFlash(req) });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/review', { ...view, queue: [], dbDown: DB_DOWN_MESSAGE, flash: takeFlash(req) });
  }
});

router.get('/admin/review/photos/:id.jpg', requireRole(ACCESS.reviewQueue), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (req.user.isTest) return res.status(403).end();
  try {
    const [photo] = isUuid(req.params.id) ? await queries.run('app-review-photo', [req.params.id]) : [];
    return await sendPhoto(res, photo, 'private, no-store');
  } catch (err) {
    return next(err);
  }
});

// Approve: Q11 (the update and its audit_log row in one statement). CSRF is checked
// app-wide from the hidden _csrf field in the form.
router.post('/admin/review/:id/approve', requireRole(ACCESS.reviewQueue), refuseTestAccount, async (req, res, next) => {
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
router.post('/admin/review/:id/reject', requireRole(ACCESS.reviewQueue), refuseTestAccount, async (req, res, next) => {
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

// ---------- Inquiries (editor and admin) ----------
// Inquiries hold donors' and partners' personal details, so the whole group is
// ACCESS.inquiries (editor+). Every write is a POST: CSRF-checked app-wide (app.js),
// refused for local test accounts (they have no app_user row to record), and answered with
// a flash message and a redirect, so reloading a page never repeats the action.

// Ids in the address are plain integers. Anything else (letters, a leading zero, 20
// digits) is not an inquiry, so it falls through to the 404 page without a database call.
const ID_PATTERN = /^[1-9]\d{0,8}$/;
const SMALLINT_MAX = 32767;
const INT_MAX = 2147483647;

// One list filter from the address bar. Empty = no filter (Q7 treats NULL as "any").
// A value that is not a whole number in range is dropped and reported on the page; it is
// never put into SQL text. The accepted number then travels to Postgres as a bind
// parameter ($1..$4 in Q7), so even a valid value cannot change the query's shape.
function readFilter(raw, max) {
  if (raw === undefined || raw === '') return { value: null, bad: false };
  if (typeof raw === 'string' && ID_PATTERN.test(raw) && Number(raw) <= max) return { value: Number(raw), bad: false };
  return { value: null, bad: true };
}

router.get('/admin/inquiries', requireRole(ACCESS.inquiries), async (req, res, next) => {
  const filters = {
    type: readFilter(req.query.type, SMALLINT_MAX),
    status: readFilter(req.query.status, SMALLINT_MAX),
    owner: readFilter(req.query.owner, INT_MAX),
    pillar: readFilter(req.query.pillar, SMALLINT_MAX),
  };
  const ignored = Object.entries(filters).filter(([, f]) => f.bad).map(([name]) => name);
  const view = { layout: 'layouts/admin', title: 'Inquiries', flash: takeFlash(req), ignored };
  try {
    const [rows, overdueRows, types, statuses, owners, pillars] = await Promise.all([
      // Q7 parameters, in order: type, status, owner, pillar (NULL = no filter).
      queries.run('q07', [filters.type.value, filters.status.value, filters.owner.value, filters.pillar.value]),
      queries.run('q08'), // Q8: inquiries with no staff reply after 5 business days
      queries.run('app-inquiry-types'),
      queries.run('app-crm-statuses'),
      queries.run('app-staff-owners'),
      queries.run('app-focus-areas'),
    ]);
    // A row is overdue when Q8 lists its inquiry_id (Q8 already skips closed inquiries).
    const overdue = new Set(overdueRows.map((r) => r.inquiry_id));
    const inquiries = rows.map((r) => ({ ...r, overdue: overdue.has(r.inquiry_id) }));
    res.render('admin/inquiries', {
      ...view,
      inquiries,
      overdueShown: inquiries.filter((r) => r.overdue).length,
      overdueTotal: overdueRows.length,
      options: { types, statuses, owners, pillars },
      selected: { type: filters.type.value, status: filters.status.value, owner: filters.owner.value, pillar: filters.pillar.value },
    });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/inquiries', {
      ...view, dbDown: DB_DOWN_MESSAGE, inquiries: [], overdueShown: 0, overdueTotal: 0,
      options: { types: [], statuses: [], owners: [], pillars: [] }, selected: {},
    });
  }
});

// Test accounts can read inquiries but not change them (no app_user row for the note
// author, the reply sender or the person who closes).
function refuseTestInquiryWrite(req, res, next) {
  if (!req.user.isTest) return next();
  setFlash(req, 'error', 'Test accounts can look around but cannot change inquiries. Sign in with a real staff account to do that.');
  return res.redirect(ID_PATTERN.test(req.params.id) ? `/admin/inquiries/${req.params.id}` : '/admin/inquiries');
}

// Loads the inquiry named in the address onto req.inquiry. A bad or unknown id is a 404.
async function loadInquiry(req, res, next) {
  if (!ID_PATTERN.test(req.params.id) || Number(req.params.id) > INT_MAX) return next('route');
  try {
    const [inquiry] = await queries.run('app-inquiry-detail', [Number(req.params.id)]);
    if (!inquiry) return next('route');
    req.inquiry = inquiry;
    return next();
  } catch (err) {
    return next(err);
  }
}

const inquiryPath = (inquiry) => `/admin/inquiries/${inquiry.inquiry_id}`;

router.get('/admin/inquiries/:id', requireRole(ACCESS.inquiries), loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const [focus, notes, replies, statuses, owners, overdueRows, triageRows, draftRows, types, focusAreas] = await Promise.all([
      queries.run('app-inquiry-focus', [inquiry.inquiry_id]),
      queries.run('app-inquiry-notes', [inquiry.account_id]),
      queries.run('app-inquiry-replies', [inquiry.inquiry_id]),
      queries.run('app-crm-statuses'),
      queries.run('app-staff-owners'),
      queries.run('q08'),
      queries.run('app-ai-triage-get', [inquiry.inquiry_id]),
      queries.run('app-ai-draft-latest', [inquiry.inquiry_id]),
      queries.run('app-inquiry-types'),
      queries.run('app-focus-areas'),
    ]);
    // Same Q8 rule as the list: this inquiry is overdue when Q8 lists it.
    const overdue = overdueRows.some((r) => r.inquiry_id === inquiry.inquiry_id);
    const draft = draftRows[0] || null;
    res.render('admin/inquiry', {
      layout: 'layouts/admin', title: `Inquiry from ${inquiry.full_name}`,
      inquiry, focus, notes, replies, statuses, owners, overdue, flash: takeFlash(req),
      triage: triageRows[0] || null, draft, types, focusAreas,
      aiConfigured: ai.isConfigured(), valueTiers: ai.VALUE_TIERS,
      defaultSubject: draft ? draft.subject : 'Re: your message to Solomon Rise & Care Association',
      defaultBody: draft ? draft.body : '',
    });
  } catch (err) {
    next(err);
  }
});

// AI triage and first-draft reply (brief: "AI-assisted features"). A staff member presses the
// button, so bots on the public form can never make the app spend money; the model is called
// from the server only, with the message text (contact details removed), never the sender's
// name, email or phone. The answer is saved as a SUGGESTION (ai_triage) and a DRAFT email;
// nothing is sent or assigned. Every call is logged in ai_run, and the number of calls in any
// 24 hours is capped (config.ai.dailyCap), which bounds the bill whatever anyone does.
router.post('/admin/inquiries/:id/ai', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const id = inquiry.inquiry_id;
    if (inquiry.closed_at) {
      setFlash(req, 'error', 'This inquiry is closed, so AI triage is not available for it.');
    } else if (!ai.isConfigured()) {
      setFlash(req, 'error', 'AI unavailable: the AI assistant is switched off. Triage and reply by hand; nothing was changed.');
    } else if ((await queries.run('app-ai-triage-get', [id])).length) {
      setFlash(req, 'error', 'This inquiry already has an AI suggestion.');
    } else {
      const [{ calls }] = await queries.run('app-ai-run-count');
      if (calls >= config.ai.dailyCap) {
        await queries.run('app-ai-run-insert', [config.ai.model, ai.PROMPT_VERSION, 'fallback', null, null]);
        setFlash(req, 'error', `AI unavailable: the daily limit of ${config.ai.dailyCap} AI requests has been reached. Triage and reply by hand; it frees up as the last 24 hours roll over.`);
      } else {
        const [types, focusAreas, focus, owners] = await Promise.all([
          queries.run('app-ai-lookups'), queries.run('app-focus-areas'),
          queries.run('app-inquiry-focus', [id]), queries.run('app-staff-owners'),
        ]);
        const result = await ai.triageInquiry({
          message: inquiry.message, typeLabel: inquiry.type, focusNames: focus.map((f) => f.name),
          givingRange: inquiry.giving_range, isOrganization: inquiry.is_organization, types, focusAreas,
        });
        const usage = result.usage || {};
        if (!result.available) {
          // A call that failed still counts toward the cap and is logged; "off" never reaches here.
          if (result.called) await queries.run('app-ai-run-insert', [config.ai.model, ai.PROMPT_VERSION, 'failed', usage.inputTokens ?? null, usage.outputTokens ?? null]);
          setFlash(req, 'error', 'AI unavailable right now. Triage and reply by hand; nothing was changed. You can try again in a minute.');
        } else {
          const v = result.value;
          const [run] = await queries.run('app-ai-run-insert', [result.model, result.promptVersion, 'ok', usage.inputTokens ?? null, usage.outputTokens ?? null]);
          // Suggested owner = the default owner of the type the AI chose (a plain rule, so no
          // staff names are sent to the model), and only if that person is still an active editor/admin.
          const typeRow = types.find((t) => t.inquiry_type_id === v.typeId);
          const owner = typeRow && owners.some((o) => o.user_id === typeRow.default_owner_user_id) ? typeRow.default_owner_user_id : null;
          try {
            await queries.run('app-ai-triage-insert', [id, run.ai_run_id, v.typeId, v.focusAreaId, v.valueTier, v.isSpam, owner]);
          } catch (err) {
            if (err.code === '23505') {
              setFlash(req, 'error', 'This inquiry already has an AI suggestion.');
              return res.redirect(inquiryPath(inquiry));
            }
            throw err;
          }
          if (v.draft) await queries.run('app-ai-draft-insert', [id, inquiry.contact_id, v.draft.subject, v.draft.body, run.ai_run_id]);
          setFlash(req, 'ok', v.isSpam
            ? 'AI suggests this is spam. Check it before relying on it; no draft reply was made.'
            : `AI suggestion saved${v.draft ? ' with a draft reply in the reply box' : (v.draftDropped ? ' (its draft reply was discarded because it did not pass the safety checks)' : '')}. Check it before relying on it.`);
        }
      }
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Record the staff member's decision about the AI suggestion. The AI's own answer
// (predicted_*) is never changed, so Q13 can measure how often staff accept or override it.
router.post('/admin/inquiries/:id/ai-review', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const [types, focusAreas, owners] = await Promise.all([
      queries.run('app-inquiry-types'), queries.run('app-focus-areas'), queries.run('app-staff-owners'),
    ]);
    const wholeNumber = (v) => (typeof v === 'string' && ID_PATTERN.test(v) ? Number(v) : null);
    const type = types.find((t) => t.inquiry_type_id === wholeNumber(req.body.type_id));
    const focusArea = focusAreas.find((f) => f.focus_area_id === wholeNumber(req.body.focus_area_id));
    const tier = ai.VALUE_TIERS.includes(req.body.value_tier) ? req.body.value_tier : null;
    const ownerRaw = req.body.owner_user_id;
    const owner = ownerRaw === '' || ownerRaw === undefined ? null : owners.find((o) => o.user_id === wholeNumber(ownerRaw));
    if (!type || !focusArea || !tier || (ownerRaw !== '' && ownerRaw !== undefined && !owner)) {
      setFlash(req, 'error', 'Choose a type, a focus area, a value and (optionally) an owner from the lists.');
    } else {
      const rows = await queries.run('app-ai-triage-review', [
        inquiry.inquiry_id, type.inquiry_type_id, focusArea.focus_area_id, tier,
        req.body.is_spam === 'on', owner ? owner.user_id : null, req.user.user_id,
      ]);
      if (rows.length) setFlash(req, 'ok', 'Your review is saved. It shows how often the AI suggestion needed changing. To assign the owner, use "Set owner" above.');
      else setFlash(req, 'error', 'This inquiry has no AI suggestion to review.');
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Set the account's CRM status (New ... Closed).
router.post('/admin/inquiries/:id/status', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const statusId = readFilter(req.body.crm_status_id, SMALLINT_MAX).value;
    const statuses = await queries.run('app-crm-statuses');
    const chosen = statuses.find((s) => s.crm_status_id === statusId);
    if (!chosen) setFlash(req, 'error', 'Choose one of the listed statuses.');
    else {
      await queries.run('app-account-status-update', [inquiry.account_id, chosen.crm_status_id]);
      setFlash(req, 'ok', `Status for ${inquiry.account} set to ${chosen.label}.`);
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Set (or clear) the account's owner.
router.post('/admin/inquiries/:id/owner', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const raw = req.body.owner_user_id;
    const ownerId = raw === '' ? null : readFilter(raw, INT_MAX).value;
    const owners = await queries.run('app-staff-owners');
    const chosen = ownerId === null ? null : owners.find((o) => o.user_id === ownerId);
    if (raw !== '' && !chosen) setFlash(req, 'error', 'Choose one of the listed staff members, or "Unassigned".');
    else {
      await queries.run('app-account-owner-update', [inquiry.account_id, chosen ? chosen.user_id : null]);
      setFlash(req, 'ok', chosen ? `Owner for ${inquiry.account} set to ${chosen.display_name}.` : `${inquiry.account} is now unassigned.`);
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Add a staff note to the account, tied to this inquiry.
router.post('/admin/inquiries/:id/note', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    if (body.length < 1 || body.length > 2000) setFlash(req, 'error', 'Write a note of 1 to 2000 characters.');
    else {
      await queries.run('app-note-insert', [inquiry.account_id, inquiry.inquiry_id, req.user.user_id, body]);
      setFlash(req, 'ok', 'Note added.');
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// "Log reply sent": send the reply through the mail stub, then record it as a sent
// staff_reply. That row is what clears the 5-business-day flag (Q8 looks for it).
// Order matters: the email goes first, so a failed send is never recorded as sent.
router.post('/admin/inquiries/:id/reply', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const subject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    if (inquiry.closed_at) setFlash(req, 'error', 'This inquiry is closed, so a reply can no longer be logged on it.');
    else if (subject.length < 1 || subject.length > 200) setFlash(req, 'error', 'Give the reply a subject of 1 to 200 characters.');
    else if (body.length < 5 || body.length > 4000) setFlash(req, 'error', 'Write the reply you sent, 5 to 4000 characters.');
    else {
      try {
        await sendEmail({ to: inquiry.email, subject, text: body });
      } catch (err) {
        console.error('[inquiry reply] email not sent:', err.message);
        setFlash(req, 'error', 'The email could not be sent, so nothing was logged. Try again in a minute.');
        return res.redirect(inquiryPath(inquiry));
      }
      await queries.run('app-reply-insert', [inquiry.inquiry_id, inquiry.contact_id, subject, req.user.user_id, body]);
      setFlash(req, 'ok', `Reply logged as sent to ${inquiry.full_name}. The 5-day flag is cleared.`);
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Close the inquiry (sets closed_at; Q8 and the sidebar count then skip it).
router.post('/admin/inquiries/:id/close', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const rows = await queries.run('app-inquiry-close', [inquiry.inquiry_id, req.user.user_id]);
    if (rows.length) setFlash(req, 'ok', 'Inquiry closed.');
    else setFlash(req, 'error', 'This inquiry was already closed. Nothing was changed.');
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// ---------- CRM export (admin only) ----------
// The page (GET) only explains; the download is a POST so the CSRF token protects it and a
// link or image on another site can never trigger an export or fill the audit log.
router.get('/admin/export', requireRole(ACCESS.crmExport), (req, res) => {
  res.render('admin/export', { layout: 'layouts/admin', title: 'CRM export', flash: takeFlash(req) });
});

router.post('/admin/export', requireRole(ACCESS.crmExport), async (req, res, next) => {
  // The export is recorded in audit_log against a staff member; a local test account has
  // no app_user row to record, so it is refused like every other test-account write.
  if (req.user.isTest) {
    setFlash(req, 'error', 'Test accounts can look around but cannot export. Sign in with a real admin account to do that.');
    return res.redirect('/admin/export');
  }
  try {
    // Q16 is two statements: the SELECT, then the audit_log INSERT. queries.run() runs a
    // multi-statement file inside ONE transaction, one statement per call, so the audit row
    // exists only if the rows were read, and a failure leaves neither. $1 = who, $2 = detail.
    const rows = await queries.run('q16', [req.user.user_id, 'CRM export (CSV download)']);
    const csv = toCsv(
      ['Account', 'Organization', 'Status', 'Owner', 'Contact', 'Email', 'Country'],
      rows.map((r) => [r.name, r.is_organization ? 'Yes' : 'No', r.status, r.owner, r.full_name, r.email, r.country_code]),
    );
    // Dated in Honiara time, the office's calendar day.
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Guadalcanal' });
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="srca-crm-export-${day}.csv"`,
      'Cache-Control': 'no-store', // personal details: never kept by a browser or proxy cache
    });
    return res.send(csv);
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    setFlash(req, 'error', DB_DOWN_MESSAGE);
    return res.redirect('/admin/export');
  }
});

router.get('/admin/users', requireRole(ACCESS.staffAccounts), placeholder(
  'Staff accounts',
  'Add staff, change roles and deactivate accounts. Built in a later pass.',
));
// Tabs from the team design notes (manage inquiries, the Lite CRM, publish updates and
// results, photo/consent management). Behind their intended role rules now; the tools
// themselves are later passes. Inquiries already save from the public form (POST /contact).
// ---------- Updates and results: the CMS (editor and admin) ----------
// An item (content_item) has numbered versions (content_version). Saving an edit ALWAYS
// adds a new DRAFT version; nothing a visitor sees changes until someone presses Publish.
// Publish makes the chosen draft the live version and archives the one that was live, in
// one transaction, so an item never has two published versions (Q5 reads every
// published row). Editors and admins may both publish (brief: "editor or admin").

const CONTENT_TYPES = [
  { code: 'story', label: 'Story' },
  { code: 'page', label: 'Page' },
  { code: 'business_profile', label: 'Business profile' },
  { code: 'block', label: 'Block (part of a page, not shown on its own)' },
];
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BODY_MAX = 6000; // the app-wide form limit is 10 KB (app.js), so a body must fit under it

// Test accounts have no app_user row (created_by / published_by must point at one).
const refuseTestTo = (backTo, what) => (req, res, next) => {
  if (!req.user.isTest) return next();
  setFlash(req, 'error', `Test accounts can look around but cannot ${what}. Sign in with a real staff account to do that.`);
  return res.redirect(backTo(req));
};

// Title + body checks shared by "create" and "save a new draft".
function readVersionFields(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const text = typeof body.body === 'string' ? body.body.replace(/\r\n/g, '\n').trim() : '';
  const errors = {};
  if (!title) errors.title = 'Enter a title.';
  else if (title.length > 200) errors.title = 'Keep the title under 200 characters.';
  if (!text) errors.body = 'Write the text.';
  else if (text.length > BODY_MAX) errors.body = `Keep the text under ${BODY_MAX} characters.`;
  return { title, text, errors };
}

router.get('/admin/updates', requireRole(ACCESS.content), async (req, res, next) => {
  const view = { layout: 'layouts/admin', title: 'Updates and results', flash: takeFlash(req) };
  try {
    res.render('admin/updates', { ...view, items: await queries.run('app-content-list'), types: CONTENT_TYPES });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/updates', { ...view, items: [], types: CONTENT_TYPES, dbDown: DB_DOWN_MESSAGE });
  }
});

async function loadNewForm(values, errors, status) {
  const [stories, projects] = await Promise.all([queries.run('app-content-story-entries'), queries.run('app-content-projects')]);
  return { layout: 'layouts/admin', title: 'New item', types: CONTENT_TYPES, stories, projects, values, errors, status };
}

router.get('/admin/updates/new', requireRole(ACCESS.content), async (req, res, next) => {
  try {
    const data = await loadNewForm({ content_type: 'story', slug: '', title: '', body: '', entry_id: '', project_id: '' }, {});
    res.render('admin/update-new', { ...data, flash: takeFlash(req) });
  } catch (err) { next(err); }
});

router.post('/admin/updates', requireRole(ACCESS.content), refuseTestTo(() => '/admin/updates', 'create items'), async (req, res, next) => {
  try {
    const raw = (k) => (typeof req.body[k] === 'string' ? req.body[k].trim() : '');
    const values = { content_type: raw('content_type'), slug: raw('slug'), title: raw('title'), body: raw('body'), entry_id: raw('entry_id'), project_id: raw('project_id') };
    const { title, text, errors } = readVersionFields(req.body);
    const stories = await queries.run('app-content-story-entries');
    const projects = await queries.run('app-content-projects');

    if (!CONTENT_TYPES.some((t) => t.code === values.content_type)) errors.content_type = 'Choose a type.';
    if (!values.slug) errors.slug = 'Enter a slug (the last part of the web address).';
    else if (values.slug.length < 3 || values.slug.length > 120 || !SLUG_PATTERN.test(values.slug)) errors.slug = 'Use 3 to 120 lowercase letters, numbers and single hyphens, for example water-at-home.';
    else if ((await queries.run('app-content-slug-taken', [values.slug])).length) errors.slug = 'That slug is already used by another item. Choose a different one.';
    let entryId = null;
    let projectId = null;
    if (values.content_type === 'story') {
      if (!isUuid(values.entry_id) || !stories.some((s) => s.entry_id === values.entry_id)) errors.entry_id = 'Choose the story entry this is about.';
      else entryId = values.entry_id;
    }
    if (values.content_type === 'business_profile') {
      const found = projects.find((p) => String(p.project_id) === values.project_id);
      if (!found) errors.project_id = 'Choose the business this profile describes.';
      else projectId = found.project_id;
    }

    if (Object.keys(errors).length) {
      return res.status(400).render('admin/update-new', { layout: 'layouts/admin', title: 'New item', types: CONTENT_TYPES, stories, projects, values, errors, flash: null });
    }
    let contentId;
    try {
      contentId = await queries.withTransaction(async (client) => {
        const { rows } = await queries.runOn(client, 'app-content-item-insert', [values.content_type, values.slug, projectId, entryId]);
        await queries.runOn(client, 'app-content-version-insert', [rows[0].content_id, 1, title, text, req.user.user_id]);
        return rows[0].content_id;
      });
    } catch (err) {
      if (err.code !== '23505') throw err; // two people took the slug at the same moment
      errors.slug = 'That slug is already used by another item. Choose a different one.';
      return res.status(400).render('admin/update-new', { layout: 'layouts/admin', title: 'New item', types: CONTENT_TYPES, stories, projects, values, errors, flash: null });
    }
    setFlash(req, 'ok', 'Item created as a draft. Review it, then publish when it is ready.');
    return res.redirect(`/admin/updates/${contentId}`);
  } catch (err) {
    return next(err);
  }
});

async function loadItem(req, res, next) {
  if (!ID_PATTERN.test(req.params.id) || Number(req.params.id) > INT_MAX) return next('route');
  try {
    const [item] = await queries.run('app-content-item', [Number(req.params.id)]);
    if (!item) return next('route');
    req.item = item;
    return next();
  } catch (err) {
    return next(err);
  }
}
const itemPath = (item) => `/admin/updates/${item.content_id}`;

router.get('/admin/updates/:id', requireRole(ACCESS.content), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    const versions = await queries.run('app-content-versions', [item.content_id]);
    const live = versions.find((v) => v.status === 'published') || null;
    const newest = versions[0];
    // Is the live version actually on the public site? Stories also need an approved entry
    // and consent (app-public-content-one), so "published" can still mean "hidden".
    const visible = live ? (await queries.run('app-public-content-one', [item.slug])).length > 0 : false;
    res.render('admin/update-edit', {
      layout: 'layouts/admin', title: newest.title || item.slug,
      item, versions, live, newest, visible, values: null, errors: {}, flash: takeFlash(req),
    });
  } catch (err) { next(err); }
});

// Save an edit: a NEW draft version (the live one is untouched until Publish).
router.post('/admin/updates/:id', requireRole(ACCESS.content), refuseTestTo((req) => (ID_PATTERN.test(req.params.id) ? `/admin/updates/${req.params.id}` : '/admin/updates'), 'save changes'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    const { title, text, errors } = readVersionFields(req.body);
    if (Object.keys(errors).length) {
      const versions = await queries.run('app-content-versions', [item.content_id]);
      const live = versions.find((v) => v.status === 'published') || null;
      const visible = live ? (await queries.run('app-public-content-one', [item.slug])).length > 0 : false;
      return res.status(400).render('admin/update-edit', {
        layout: 'layouts/admin', title: versions[0].title || item.slug,
        item, versions, live, newest: versions[0], visible, values: { title, body: text }, errors, flash: null,
      });
    }
    try {
      await queries.withTransaction(async (client) => {
        const { rows } = await queries.runOn(client, 'app-content-version-next', [item.content_id]);
        await queries.runOn(client, 'app-content-version-insert', [item.content_id, rows[0].next_no, title, text, req.user.user_id]);
      });
      setFlash(req, 'ok', 'Saved as a new draft. The public site has not changed; publish the draft to make it live.');
    } catch (err) {
      if (err.code !== '23505') throw err; // another editor saved the same version number at the same moment
      setFlash(req, 'error', 'Someone else saved this item at the same moment. Check the newest version below, then save again.');
    }
    return res.redirect(itemPath(item));
  } catch (err) {
    return next(err);
  }
});

// Publish a draft: archive the live version, then make this one live, in one transaction.
router.post('/admin/updates/:id/publish', requireRole(ACCESS.content), refuseTestTo((req) => (ID_PATTERN.test(req.params.id) ? `/admin/updates/${req.params.id}` : '/admin/updates'), 'publish'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    const versionId = typeof req.body.version_id === 'string' && /^[1-9]\d{0,17}$/.test(req.body.version_id) ? req.body.version_id : null;
    if (!versionId) {
      setFlash(req, 'error', 'Choose a draft to publish.');
      return res.redirect(itemPath(item));
    }
    try {
      await queries.withTransaction(async (client) => {
        await queries.runOn(client, 'app-content-archive-live', [item.content_id]);
        const { rows } = await queries.runOn(client, 'app-content-publish', [versionId, item.content_id, req.user.user_id]);
        if (!rows.length) throw Object.assign(new Error('not a draft'), { code: 'NOT_A_DRAFT' }); // rolls the archive back too
      });
      setFlash(req, 'ok', 'Published. The earlier live version is kept in the history as archived.');
    } catch (err) {
      if (err.code !== 'NOT_A_DRAFT') throw err;
      setFlash(req, 'error', 'That version is not a draft of this item (it may already be published). Nothing was changed.');
    }
    return res.redirect(itemPath(item));
  } catch (err) {
    return next(err);
  }
});

// Take the live version off the public site (it stays in the history as archived).
router.post('/admin/updates/:id/unpublish', requireRole(ACCESS.content), refuseTestTo((req) => (ID_PATTERN.test(req.params.id) ? `/admin/updates/${req.params.id}` : '/admin/updates'), 'unpublish'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    const rows = await queries.run('app-content-unpublish', [item.content_id]);
    setFlash(req, rows.length ? 'ok' : 'error', rows.length ? 'Taken off the public site. The text is kept in the history.' : 'Nothing was live, so nothing changed.');
    return res.redirect(itemPath(item));
  } catch (err) {
    return next(err);
  }
});

// ---------- Photos and consent (editor and admin) ----------
// Lists every consent a field worker recorded. Withdrawing one stamps withdrawn_at (Q12),
// which removes the people's photos from Q4 and any published story from the public pages
// (app-public-content). Consent rows are never deleted: the withdrawal itself is the record.
router.get('/admin/photos', requireRole(ACCESS.photosConsent), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const view = { layout: 'layouts/admin', title: 'Photos and consent', flash: takeFlash(req) };
  if (req.user.isTest) return res.render('admin/photos', { ...view, consents: [], publicPhotoCount: 0 });
  try {
    const [consents, publicPhotos] = await Promise.all([queries.run('app-consent-list'), queries.run('q04')]);
    res.render('admin/photos', { ...view, consents, publicPhotoCount: publicPhotos.length });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/photos', { ...view, consents: [], publicPhotoCount: 0, dbDown: DB_DOWN_MESSAGE });
  }
});

router.post('/admin/photos/:id/withdraw', requireRole(ACCESS.photosConsent), refuseTestTo(() => '/admin/photos', 'withdraw consent'), async (req, res, next) => {
  try {
    const id = req.params.id;
    const note = typeof req.body.withdrawal_note === 'string' ? req.body.withdrawal_note.trim() : '';
    if (!isUuid(id)) { setFlash(req, 'error', 'That consent could not be found.'); return res.redirect('/admin/photos'); }
    if (note.length < 5 || note.length > 300) {
      setFlash(req, 'error', 'To withdraw consent, write a short note (5 to 300 characters) saying why and who asked.');
      return res.redirect(`/admin/photos#consent-${id}`);
    }
    const [consent] = await queries.run('app-consent-one', [id]);
    if (!consent) { setFlash(req, 'error', 'That consent could not be found.'); return res.redirect('/admin/photos'); }
    if (consent.withdrawn_at) { setFlash(req, 'error', 'That consent was already withdrawn. Nothing was changed.'); return res.redirect('/admin/photos'); }
    await queries.withTransaction(async (client) => {
      // Q12 as written ($1 consent, $2 who, $3 note); rowCount tells us whether it changed a row.
      const result = await queries.runOn(client, 'q12', [id, req.user.user_id, note]);
      if (result.rowCount !== 1) return;
      await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'withdraw_consent', 'consent', id, 'Consent withdrawn']);
    });
    setFlash(req, 'ok', `Consent withdrawn for ${consent.person_name}. Their photos and any story about them are off the public site now.`);
    return res.redirect('/admin/photos');
  } catch (err) {
    return next(err);
  }
});

router.get('/admin/crm', requireRole(ACCESS.crm), placeholder(
  'Lite CRM',
  'Partners, donors and everyone who has sent an inquiry: notes, extra contacts, an owner and a status from New to Partner/Donor. Built in a later pass.',
));

module.exports = router;
