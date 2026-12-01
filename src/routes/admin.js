// Admin site routes. Placeholders only in pass 1. requireLogin / requireRole
// (middleware/auth.js) are deliberately NOT applied yet: there is no login to
// satisfy them, and wiring them now would lock everyone out of the skeleton.
const express = require('express');

const router = express.Router();

// Tue morning: dashboard with the IS 403 live metric (inquiries awaiting reply,
// entries pending review) above the inquiry list. Will use requireLogin. Protect.
router.get('/admin', (req, res) => res.render('public/coming-soon', {
  title: 'Staff dashboard',
  intro: 'Inquiries waiting for a reply and field entries waiting for review. Staff sign-in comes first.',
}));

// Tue morning: email + password, then TOTP (MFA), signed session cookie. Protect.
router.get('/admin/login', (req, res) => res.render('public/coming-soon', {
  title: 'Staff sign in',
  intro: 'SR&C staff will sign in here with their email, password and an authenticator code.',
}));

module.exports = router;
