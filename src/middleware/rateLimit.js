// Rate limits and a spam trap for public forms. Counters live in each instance's memory: with several instances a client could get N times the cap,
// which is fine for spam control and avoids a Redis/database dependency.
const { rateLimit } = require('express-rate-limit');

// One friendly page for every limit instead of a bare 429.
function tooMany(req, res) {
  res.status(429).render('error', {
    title: 'Please wait a few minutes',
    message: 'We received several messages from you in a short time. Please wait 10 minutes and try again. Your earlier messages have reached us.',
  });
}

// Inquiry form: a real person sends one or two, so 5 in 10 minutes is generous.
const inquiryLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooMany,
});

// Staff sign-in: slows password guessing. Only failed attempts count, so staff sharing an office IP aren't locked out by normal use.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler(req, res) {
    res.status(429).render('admin/login', {
      layout: 'layouts/admin',
      title: 'Sign in',
      email: '',
      next: '',
      error: 'Too many sign-in attempts from this connection. Wait 15 minutes, then try again.',
      notice: null,
      testLogins: [], // the sign-in view expects this list (src/testAccounts.js); none shown while locked out
    });
  },
});

/**
 * Honeypot: a form field humans never see (hidden by CSS, skipped by keyboard and
 * screen readers) but naive bots fill in. A filled field is treated as spam: the
 * request is answered as if it succeeded, so the bot learns nothing, and nothing is
 * saved. Render the field with the partials/honeypot.ejs include.
 * @param {string} [field] name of the hidden field
 */
function honeypot(field = 'website') {
  return function honeypotCheck(req, res, next) {
    if (req.body && typeof req.body[field] === 'string' && req.body[field].trim() !== '') {
      console.warn('[honeypot] spam submission dropped on', req.path);
      return res.status(200).render('public/coming-soon', {
        title: 'Thank you',
        intro: 'Your message has been received.',
      });
    }
    return next();
  };
}

module.exports = { inquiryLimiter, loginLimiter, honeypot };
