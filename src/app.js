// Express application: security headers, views, static files, routes, health check
// and error handling. server.js starts it; keeping the two apart lets tests load the
// app without opening a port.
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const expressLayouts = require('express-ejs-layouts');
const config = require('./config');
const db = require('./integrations/db');

const app = express();

// Behind the AWS load balancer the original request arrives as HTTP with an
// X-Forwarded-Proto header; trusting the first proxy lets req.secure and req.ip
// report the real client values (needed for HTTPS redirects and rate limits later).
app.set('trust proxy', 1);
app.disable('x-powered-by');

// helmet's defaults set a strict Content-Security-Policy (scripts, styles and fonts
// from this site only), which works because the site uses no CDNs and no inline
// scripts. upgrade-insecure-requests is turned off locally, where there is no HTTPS.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'upgrade-insecure-requests': config.isProduction ? [] : null,
    },
  },
}));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layouts/site');

// Values every template needs. currentPath drives aria-current in the nav.
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.title = undefined;
  next();
});

// Static files. Fonts and CSS get a long cache; the manifest stays short-lived so
// changes reach installed field phones quickly.
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: config.isProduction ? '7d' : 0,
  // public/field/ holds the manifest (and later sw.js). Without this, a request for
  // /field would be redirected to /field/ instead of reaching the field app route.
  redirect: false,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
  },
}));

// Health check for the load balancer. 200 only when the app AND the database
// answer, so the balancer stops sending traffic to an instance that lost RDS.
// No details in the body: it is public.
app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.status(200).json({ status: 'ok', db: 'ok' });
  } catch (err) {
    console.error('[health] database check failed:', err.message);
    res.status(503).json({ status: 'error', db: 'unreachable' });
  }
});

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
  console.error('[error]', err);
  res.status(err.status || 500).render('error', {
    title: 'Something went wrong',
    message: 'The page could not load. Try again in a minute. If it keeps happening, contact SR&C staff.',
    detail: config.isProduction ? null : err.stack,
  });
});

module.exports = app;
