// Express application: security headers, HTTPS, compression, static files, sessions,
// CSRF, views, routes, health checks and error handling. server.js starts it; keeping
// the two apart lets tests load the app without opening a port.
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const expressLayouts = require('express-ejs-layouts');
const config = require('./config');
const db = require('./integrations/db');
const requireHttps = require('./middleware/https');
const session = require('./middleware/session');
const csrf = require('./middleware/csrf');
const navItems = require('./nav');
const adminNav = require('./adminNav');
const { organization } = require('./content');
const { hasRole } = require('./middleware/auth');
const { ACCESS } = require('./access');

const app = express();

// Behind the AWS load balancer the original request arrives as HTTP with an
// X-Forwarded-Proto header; trusting the first proxy lets req.secure and req.ip
// report the real client values (HTTPS redirect, secure cookies, rate limits).
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Health checks come first: no redirect, no session, no compression work, no views.
// /health is shallow (is the process up?) so a brief database blip does not make the
// ALB pull every instance at once and take the whole site down. /health/deep also
// checks the database, for people and monitoring. Neither body reveals any detail.
app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
app.get('/health/deep', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('[health/deep] database check failed:', err.message);
    res.status(503).json({ status: 'error' });
  }
});

app.use(requireHttps);

// helmet's defaults set a strict Content-Security-Policy (scripts, styles and fonts
// from this site only), which works because the site uses no CDNs and no inline
// scripts. HSTS is on by default (one year); browsers only honour it over HTTPS, so
// it takes effect in production. upgrade-insecure-requests is off locally (no HTTPS).
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'upgrade-insecure-requests': config.isProduction ? [] : null,
    },
  },
}));

// Gzip text responses (HTML, CSS, JS, JSON, webmanifest). Done in the app rather than
// relying on Beanstalk's nginx, whose gzip settings we would have to verify per
// platform version; this way the field app's 1 MB budget holds wherever it runs.
app.use(compression({
  filter: (req, res) => /webmanifest/.test(res.getHeader('Content-Type') || '') || compression.filter(req, res),
}));

// Static files, cached per kind of file instead of one global maxAge:
//  - /fonts: a year, immutable. Font files never change in place; a new brand font
//    gets a new file name.
//  - /field: a day. Field assets are meant to be kept (the service worker will
//    precache them later), and phones on slow 3G should not refetch them.
//  - everything else (css, js, favicon): 5 minutes, then revalidate with the ETag, so a
//    brand change in tokens.css reaches visitors within minutes of a deploy.
app.use(express.static(path.join(__dirname, '..', 'public'), {
  // public/field/ holds the manifest and icons. Without this, a request for /field
  // would be redirected to /field/ instead of reaching the field app route.
  redirect: false,
  setHeaders(res, filePath) {
    const p = filePath.replace(/\\/g, '/');
    if (p.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
    // The field service worker: always revalidated so a fix reaches phones on their next
    // online visit, and allowed to control /field (its own folder is /field/, one level
    // narrower than the app's URL /field, so the browser needs this header to permit it).
    if (p.endsWith('/public/field/sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Service-Worker-Allowed', '/field');
      return;
    }
    if (p.includes('/public/fonts/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (p.includes('/public/field/')) res.setHeader('Cache-Control', 'public, max-age=86400');
    // Client photos: a week. A changed photo gets a new file name (prepare-photos.py).
    else if (p.includes('/public/img/photos/')) res.setHeader('Cache-Control', 'public, max-age=604800');
    else res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  },
}));

// Body parsing. Form posts only, small: no public form needs more than 10 KB, and a
// low limit blunts oversized-payload abuse. JSON is parsed only on the field sync
// route (routes/field.js), not site-wide.
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

app.use(session);
app.use(csrf.provideToken);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layouts/site');

// Values every template needs. currentPath drives aria-current in the nav.
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.title = undefined;
  res.locals.navItems = navItems;
  res.locals.org = organization; // office address/phones for the footer (src/content.js)
  // Staff pages: requireLogin replaces this with the user it re-read from the database.
  res.locals.currentUser = null;
  res.locals.hasRole = hasRole;
  res.locals.ACCESS = ACCESS; // role rules for views (src/access.js), same values the routes enforce
  res.locals.adminNav = adminNav;
  next();
});

// Every POST/PUT/PATCH/DELETE must carry the session's CSRF token. Applied app-wide
// so a new form route cannot forget it.
app.use(csrf.verifyToken);

app.use(require('./routes/public'));
app.use(require('./routes/admin'));
app.use(require('./routes/field'));

// 404 for anything no route claimed.
app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Page not found',
    message: 'This page does not exist. Check the address, or use the menu to find what you need.',
  });
});

// Last-resort error handler. The full error goes to the server log; the browser
// gets a plain message. Stack traces are shown only in development, never in
// production, because they reveal file paths and code to anyone.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // The field sync API always answers in JSON, including for a body that is not valid
  // JSON or is too big, so the phone can show a message instead of parsing an HTML page.
  if (req.path.startsWith('/field/api/') && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    return res.status(err.status).json({ status: 'invalid', errors: { body: err.type === 'entity.too.large' ? 'The entry is too large.' : 'The entry is not valid JSON.' } });
  }
  // A body over the size limit is the sender's mistake, not a server fault.
  if (err.type === 'entity.too.large') {
    return res.status(413).render('error', {
      title: 'Message too long',
      message: 'What you sent is longer than this form accepts. Shorten it and try again.',
    });
  }
  console.error('[error]', err);
  return res.status(err.status || 500).render('error', {
    title: 'Something went wrong',
    message: 'The page could not load. Try again in a minute. If it keeps happening, contact SR&C staff.',
    detail: config.isProduction ? null : err.stack,
  });
});

module.exports = app;
