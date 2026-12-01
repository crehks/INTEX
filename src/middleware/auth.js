// Access control for staff pages. STUBS ONLY in pass 1: these are NOT wired into any
// route yet, because login and sessions arrive in the next step (Tue morning).
// They exist now so every route file can be written against the final interface.
//
// Roles come from app_user.role (admin | editor | viewer):
//   admin  = everything, plus CRM export and user management
//   editor = CRM, approve field entries, publish content
//   viewer = view, plus record field entries (field staff are viewers)

/** Send anyone without a signed-in session to the login page. */
function requireLogin(req, res, next) {
  // Later: check the signed session cookie for a user id AND an MFA-passed flag.
  if (req.session && req.session.userId && req.session.mfaPassed) return next();
  const back = encodeURIComponent(req.originalUrl);
  return res.redirect(`/admin/login?next=${back}`);
}

/**
 * Allow only the listed roles. Use after requireLogin.
 * @param {...('admin'|'editor'|'viewer')} roles
 */
function requireRole(...roles) {
  return function roleCheck(req, res, next) {
    const role = req.session && req.session.role;
    if (roles.includes(role)) return next();
    // 403 rather than a redirect: the person is signed in, just not allowed here.
    return res.status(403).render('error', {
      title: 'Not allowed',
      message: 'Your account does not have access to this page. Ask an SR&C admin if you need it.',
    });
  };
}

module.exports = { requireLogin, requireRole };
