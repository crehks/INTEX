
// Central configuration. Every other module reads settings from here, never from
// process.env directly, so a missing setting fails once, at startup, with a clear
// message instead of surfacing later as a confusing runtime error.
//
// Locally, values come from .env (via dotenv). On Elastic Beanstalk, values come
// from environment properties. DB_CREDENTIALS is a Secrets Manager-backed
// environment property containing JSON with "username" and "password" fields.
//
// DB_PASSWORD remains supported for local development, but should never be
// entered as a plaintext Elastic Beanstalk environment property.
// dotenv does not override existing environment variables.
require('dotenv').config();

const env = process.env;
const useStubs = env.USE_STUBS === 'true';

// Email has its own switch so real mail can go live before S3 and MFA exist.
// MAIL_STUB=false sends through Resend (needs RESEND_API_KEY). Unset, it follows
// USE_STUBS, so existing setups behave exactly as before.
const useMailStub = env.MAIL_STUB === undefined || env.MAIL_STUB.trim() === ''
  ? useStubs
  : env.MAIL_STUB.trim() === 'true';

// AI (inquiry triage + draft replies) has its own switch, like email. AI_STUB=false
// calls the real service (needs LLM_API_KEY). Unset, it follows USE_STUBS, so the live
// site keeps AI off until someone deliberately sets AI_STUB=false.
const useAiStub = env.AI_STUB === undefined || env.AI_STUB.trim() === ''
  ? useStubs
  : env.AI_STUB.trim() === 'true';

// Which model service the AI assistant calls: "gemini" (Google AI Studio / Gemini API, the
// default) or "anthropic". Only the request/response shape in integrations/ai.js differs.
const aiProvider = (env.AI_PROVIDER || '').trim().toLowerCase() || 'gemini';
if (!['gemini', 'anthropic'].includes(aiProvider)) {
  console.error('[config] AI_PROVIDER must be "gemini" or "anthropic".');
  process.exit(1);
}
const aiModel = (env.AI_MODEL || '').trim() || (aiProvider === 'gemini' ? 'gemini-3.5-flash-lite' : 'claude-haiku-5-5');

// Parse application database credentials supplied by AWS Secrets Manager.
// Elastic Beanstalk resolves DB_CREDENTIALS before starting the application.
// The application receives the complete JSON secret as an environment variable.
let dbCredentials = null;

if (env.DB_CREDENTIALS) {
  try {
    dbCredentials = JSON.parse(env.DB_CREDENTIALS);

    if (
      !dbCredentials ||
      typeof dbCredentials.username !== 'string' ||
      !dbCredentials.username.trim() ||
      typeof dbCredentials.password !== 'string' ||
      !dbCredentials.password
    ) {
      throw new Error('Missing username or password');
    }
  } catch (error) {
    // Never print the secret or parsing error details to application logs.
    console.error(
      '[config] DB_CREDENTIALS must contain valid JSON with username and password.'
    );
    process.exit(1);
  }
}

// Prefer Secrets Manager credentials when available.
// Locally, DB_USER and DB_PASSWORD can still be supplied through .env.
const dbUser = dbCredentials ? dbCredentials.username : env.DB_USER;
const dbPassword = dbCredentials ? dbCredentials.password : env.DB_PASSWORD;

// Needed in every environment.
// Database authentication can use either DB_CREDENTIALS or DB_USER/DB_PASSWORD.
const alwaysRequired = [
  'NODE_ENV', 'SESSION_SECRET',
  'DB_HOST', 'DB_PORT', 'DB_NAME',
  'PUBLIC_BASE_URL', 'MAIL_FROM', 'AWS_REGION',
];

// Only needed once real integrations are switched on (USE_STUBS=false).
const requiredWithoutStubs = ['S3_BUCKET', 'MFA_ENC_KEY'];

const required = [
  ...alwaysRequired,
  ...(useStubs ? [] : requiredWithoutStubs),
  ...(useMailStub ? [] : ['RESEND_API_KEY']),
];

const missing = required.filter(
  (name) => !env[name] || env[name].trim() === ''
);

// Validate the resolved database credentials without exposing their values.
if (!dbUser || !dbUser.trim()) {
  missing.push('DB_USER or DB_CREDENTIALS.username');
}

if (!dbPassword) {
  missing.push('DB_PASSWORD or DB_CREDENTIALS.password');
}

if (missing.length > 0) {
  // Names only: printing values could leak secrets into logs.
  console.error(
    `\n[config] Missing required environment variable(s): ${missing.join(', ')}\n` +
    '[config] Locally: copy .env.example to .env and fill them in.\n' +
    '[config] On AWS: configure Elastic Beanstalk environment properties.\n' +
    '[config] Use Secrets Manager-backed DB_CREDENTIALS for AWS database authentication.\n'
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

const testLoginEnabled =
  env.NODE_ENV !== 'production' && testLoginPassword.length >= 12;

module.exports = {
  env: env.NODE_ENV,

  testLogin: {
    enabled: testLoginEnabled,
    password: testLoginEnabled ? testLoginPassword : null
  },

  isProduction: env.NODE_ENV === 'production',
  port: Number(env.PORT) || 3000,
  sessionSecret: env.SESSION_SECRET,
  publicBaseUrl: env.PUBLIC_BASE_URL,
  useStubs,
  useMailStub,
  useAiStub,

  db: {
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    database: env.DB_NAME,

    // On AWS, these values come from the JSON in DB_CREDENTIALS.
    // Locally, they can come from DB_USER and DB_PASSWORD in .env.
    user: dbUser,
    password: dbPassword,

    ssl: env.DB_SSL === 'true',

    // Optional: path to the AWS RDS CA bundle. When set (with DB_SSL=true)
    // the app can verify the database certificate.
    sslCaPath: env.DB_SSL_CA_PATH || null,
  },

  // Optional schema-owner login used only by `npm run db:load`.
  // This account may have elevated database privileges and should never
  // be configured with the RDS master password in Elastic Beanstalk.
  // If no separate admin credentials are provided, the application account
  // is used, which may lack permissions to modify the schema.
  dbAdmin: {
    user: env.DB_ADMIN_USER || dbUser,
    password: env.DB_ADMIN_PASSWORD || dbPassword,
  },

  mail: {
    from: env.MAIL_FROM,
    resendApiKey: env.RESEND_API_KEY
  },

  storage: {
    bucket: env.S3_BUCKET,
    region: env.AWS_REGION
  },

  mfa: {
    encKey: env.MFA_ENC_KEY
  },

  // Optional: AI inquiry triage and draft replies (a "Should"). Off (staff see "AI
  // unavailable" and work by hand) unless AI_STUB=false AND a key is set. The key comes
  // from Secrets Manager on AWS; .trim() because a pasted secret can carry a newline.
  // dailyCap is the most model calls in any 24 hours: it bounds spend, because nothing
  // else does (per-IP limits are per instance and a botnet changes IPs).
  ai: {
    provider: aiProvider,
    apiKey: (env.LLM_API_KEY || '').trim() || null,
    model: aiModel,
    apiUrl: (env.AI_API_URL || '').trim() || (aiProvider === 'gemini'
      ? `https://generativelanguage.googleapis.com/v1beta/models/${aiModel}:generateContent`
      : 'https://api.anthropic.com/v1/messages'),
    apiVersion: (env.AI_API_VERSION || '').trim() || '2023-06-01', // Anthropic only
    dailyCap: Math.max(1, Math.min(1000, Number(env.AI_DAILY_CAP) || 40)),
    timeoutMs: Math.max(1000, Math.min(60000, Number(env.AI_TIMEOUT_MS) || 15000)),
  },
};
