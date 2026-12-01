// Central configuration. Every other module reads settings from here, never from
// process.env directly, so a missing setting fails once, at startup, with a clear
// message instead of surfacing later as a confusing runtime error.
//
// Locally the values come from .env (via dotenv). On Elastic Beanstalk they are
// environment properties, and DB_PASSWORD is injected from AWS Secrets Manager.
// dotenv never overrides a variable that is already set, so the same code works in both places.
require('dotenv').config();

const env = process.env;
const useStubs = env.USE_STUBS === 'true';

// Needed in every environment. SESSION_SECRET is required now, even though login
// is built later, so the deployed environment is configured correctly from day one.
const alwaysRequired = [
  'NODE_ENV', 'SESSION_SECRET',
  'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD',
  'PUBLIC_BASE_URL', 'MAIL_FROM', 'AWS_REGION',
];

// Only needed once the real integrations are switched on (USE_STUBS=false).
const requiredWithoutStubs = ['RESEND_API_KEY', 'S3_BUCKET', 'MFA_ENC_KEY'];

const required = useStubs ? alwaysRequired : [...alwaysRequired, ...requiredWithoutStubs];
const missing = required.filter((name) => !env[name] || env[name].trim() === '');

if (missing.length > 0) {
  // Names only: printing values could leak a secret into logs.
  console.error(
    `\n[config] Missing required environment variable(s): ${missing.join(', ')}\n` +
    '[config] Locally: copy .env.example to .env and fill them in.\n' +
    '[config] On AWS: set them as Elastic Beanstalk environment properties.\n'
  );
  process.exit(1);
}

// Test sign-in that needs no database (Cameron, 2026-12-01: for testing before the
// database is up). LOCAL ONLY: ignored whenever NODE_ENV is production, so it can never
// become a back door on the AWS site. The shared password lives only in each person's
// .env (TEST_LOGIN_PASSWORD, 12+ characters), never in git. Blank = switched off.
const testLoginPassword = (env.TEST_LOGIN_PASSWORD || '').trim();
if (testLoginPassword && env.NODE_ENV === 'production') {
  console.warn('[config] TEST_LOGIN_PASSWORD is set but ignored: test accounts never work in production.');
}
if (testLoginPassword && testLoginPassword.length < 12 && env.NODE_ENV !== 'production') {
  console.warn('[config] TEST_LOGIN_PASSWORD is shorter than 12 characters, so test accounts stay off.');
}
const testLoginEnabled = env.NODE_ENV !== 'production' && testLoginPassword.length >= 12;

module.exports = {
  env: env.NODE_ENV,
  testLogin: { enabled: testLoginEnabled, password: testLoginEnabled ? testLoginPassword : null },
  isProduction: env.NODE_ENV === 'production',
  port: Number(env.PORT) || 3000,
  sessionSecret: env.SESSION_SECRET,
  publicBaseUrl: env.PUBLIC_BASE_URL,
  useStubs,
  db: {
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    ssl: env.DB_SSL === 'true',
    // Optional: path to the AWS RDS CA bundle. When set (with DB_SSL=true) the app
    // verifies the database's certificate instead of only encrypting the connection.
    sslCaPath: env.DB_SSL_CA_PATH || null,
  },
  // Optional: schema-owner login used only by `npm run db:load` (it drops and creates
  // tables, which the app's own least-privilege role cannot do). Falls back to DB_USER.
  dbAdmin: {
    user: env.DB_ADMIN_USER || env.DB_USER,
    password: env.DB_ADMIN_PASSWORD || env.DB_PASSWORD,
  },
  mail: { from: env.MAIL_FROM, resendApiKey: env.RESEND_API_KEY },
  storage: { bucket: env.S3_BUCKET, region: env.AWS_REGION },
  mfa: { encKey: env.MFA_ENC_KEY },
  // Optional: the AI assistant is a "Could"; a blank key means the stub/fallback is used.
  ai: { apiKey: env.LLM_API_KEY || null },
};
