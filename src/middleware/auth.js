// Access control for staff pages: requireLogin and requireRole, the same middleware
// shape IS 403 used in class (a function (req, res, next) placed before a route).
//
// Roles come from app_user.role and are ranked, so a rule names the LOWEST role allowed:
//   viewer (1) = view, plus record field entries (field staff are viewers)
//   editor (2) = viewer + review/approve field entries, CRM, publish content
//   admin  (3) = editor + CSV export and user management
const queries = require('../db');
const testAccounts = require('../testAccounts');

const ROLE_RANK = { viewer: 1, editor: 2, admin: 3 };

// The only pages open while a temporary password is still in place.
const CHANGE_PASSWORD_OK = new Set(['/admin/password', '/admin/logout']);

/** True when the user's role is at least `minRole`. Also used by views to filter the nav. */
function hasRole(user, minRole) {
  return Boolean(user) && (ROLE_RANK[user.role] || 0) >= ROLE_RANK[minRole];
}

/**
 * Accept a post-login return path only if it stays on this site. Rejects absolute URLs
 * ("https://evil.example"), protocol-relative ones ("//evil.example") and backslash
 * tricks ("/\evil.example", which some browsers treat as "//"), so the login page
 * cannot be used as an open redirect. Anything doubtful falls back to the dashboard.
 * @param {unknown} candidate the ?next= value
 * @returns {string}
 */
function safeReturnPath(candidate) {
  const fallback = '/admin';
  if (typeof candidate !== 'string' || candidate.length > 512) return fallback;
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.includes('\\')) return fallback;
  // Resolve against a placeholder origin: if the result leaves that origin, it was not
  // a same-site path. Also refuse control characters (header splitting).
  let resolved;
  try {
    resolved = new URL(candidate, 'http://same.site');
  } catch {
    return fallback;
  }
  if (resolved.origin !== 'http://same.site' || /[\u0000-\u001f]/.test(candidate)) return fallback;
  // Never bounce back to the sign-in or sign-out endpoints themselves.
  if (resolved.pathname.startsWith('/admin/login') || resolved.pathname === '/admin/logout') return fallback;
  return resolved.pathname + resolved.search;
}

/**
 * Signed-in staff only. Re-reads the user from app_user on EVERY request (role and
 * is_active), so deactivating an account or changing a role takes effect on the user's
 * next click, not when their session runs out. Sets req.user and res.locals.currentUser.
 */
async function requireLogin(req, res, next) {
  const { userId, mfaPassed, testAccount } = req.session || {};
  // Local test accounts (src/testAccounts.js) never touch the database. If test accounts
  // have been switched off since sign-in, byId returns null and the session ends.
  if (userId && mfaPassed && testAccount) {
    const user = testAccounts.byId(userId);
    if (user) {
      req.user = user;
      res.locals.currentUser = user;
      return next();
    }
    await new Promise((resolve) => req.session.destroy(resolve));
  } else if (userId && mfaPassed) {
    try {
      const [user] = await queries.run('app-session-user', [userId]);
      if (user) {
        req.user = user;
        res.locals.currentUser = user;
        // Temporary password (new account or admin reset): nothing else opens until they choose their own.
        if (user.must_change_password && !CHANGE_PASSWORD_OK.has(req.originalUrl.split('?')[0])) {
          if (req.is('application/json') || req.originalUrl.startsWith('/field/api/')) return res.status(403).json({ status: 'password_change' });
          return res.redirect('/admin/password');
        }
        return next();
      }
      // Deactivated (or removed) since sign-in: end the session, then treat as signed out.
      await new Promise((resolve) => req.session.destroy(resolve));
    } catch (err) {
      return next(err);
    }
  }

  // JSON callers (the field app's sync and token endpoints) get a status code, not an
  // HTML redirect. originalUrl, because inside router.use('/field') req.path loses "/field".
  // The owner hint is NOT cleared here: an expired session is not an account change, and
  // the owner's photo drafts must stay visible until they sign in again (or someone else does).
  if (req.is('application/json') || req.originalUrl.startsWith('/field/api/')) return res.status(401).json({ status: 'signed_out' });
  const back = encodeURIComponent(safeReturnPath(req.originalUrl));
  return res.redirect(`/admin/login?next=${back}`);
}

/**
 * Allow `minRole` and every role above it. Use after requireLogin.
 * @param {'viewer'|'editor'|'admin'} minRole
 */
function requireRole(minRole) {
  return function roleCheck(req, res, next) {
    if (hasRole(req.user, minRole)) return next();
    // 403 rather than a redirect: the person is signed in, just not allowed here. Shown
    // inside the admin layout so they keep their navigation and can go somewhere useful.
    return res.status(403).render('admin/forbidden', {
      layout: 'layouts/admin',
      title: 'Not available for your role',
      neededRole: minRole,
    });
  };
}

module.exports = { requireLogin, requireRole, hasRole, safeReturnPath, ROLE_RANK };
