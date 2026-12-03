
// Central configuration. Other modules read settings from here, never from process.env, so a missing setting fails once at startup with a clear message.
// Locally values come from .env; on Elastic Beanstalk from environment properties. DB_CREDENTIALS is a Secrets Manager JSON secret (username, password).
// DB_PASSWORD is for local development only, never a plaintext Beanstalk property.
require('dotenv').config();

const env = process.env;
const useStubs = env.USE_STUBS === 'true';

// Email has its own switch: MAIL_STUB=false sends through Resend (needs RESEND_API_KEY). Unset, it follows USE_STUBS.
const useMailStub = env.MAIL_STUB === undefined || env.MAIL_STUB.trim() === ''
  ? useStubs
  : env.MAIL_STUB.trim() === 'true';

// AI has its own switch: AI_STUB=false calls the real service (needs LLM_API_KEY). Unset, it follows USE_STUBS, so AI stays off until switched on.
const useAiStub = env.AI_STUB === undefined || env.AI_STUB.trim() === ''
  ? useStubs
  : env.AI_STUB.trim() === 'true';

// Which model service the AI assistant calls: "gemini" (default) or "anthropic". Only the request shape in integrations/ai.js differs.
const aiProvider = (env.AI_PROVIDER || '').trim().toLowerCase() || 'gemini';
if (!['gemini', 'anthropic'].includes(aiProvider)) {
  console.error('[config] AI_PROVIDER must be "gemini" or "anthropic".');
  process.exit(1);
}
const aiModel = (env.AI_MODEL || '').trim() || (aiProvider === 'gemini' ? 'gemini-3.5-flash-lite' : 'claude-haiku-5-5');

// Read database credentials from the Secrets Manager JSON that Beanstalk passes in DB_CREDENTIALS.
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
    // Never log the secret or parse error details.
    console.error(
      '[config] DB_CREDENTIALS must contain valid JSON with username and password.'
    );
    process.exit(1);
  }
}

// Prefer Secrets Manager credentials; locally DB_USER and DB_PASSWORD from .env work too.
const dbUser = dbCredentials ? dbCredentials.username : env.DB_USER;
const dbPassword = dbCredentials ? dbCredentials.password : env.DB_PASSWORD;

// Required in every environment (database login can come from DB_CREDENTIALS or DB_USER/DB_PASSWORD).
const alwaysRequired = [
  'NODE_ENV', 'SESSION_SECRET',
  'DB_HOST', 'DB_PORT', 'DB_NAME',
  'PUBLIC_BASE_URL', 'MAIL_FROM', 'AWS_REGION',
];

// Only required once real integrations are on (USE_STUBS=false).
const requiredWithoutStubs = ['S3_BUCKET', 'MFA_ENC_KEY'];

const required = [
  ...alwaysRequired,
  ...(useStubs ? [] : requiredWithoutStubs),
  ...(useMailStub ? [] : ['RESEND_API_KEY']),
];

const missing = required.filter(
  (name) => !env[name] || env[name].trim() === ''
);

// Check the database credentials without exposing their values.
if (!dbUser || !dbUser.trim()) {
  missing.push('DB_USER or DB_CREDENTIALS.username');
}

if (!dbPassword) {
  missing.push('DB_PASSWORD or DB_CREDENTIALS.password');
}

if (missing.length > 0) {
  // Print names only, never values.
  console.error(
    `\n[config] Missing required environment variable(s): ${missing.join(', ')}\n` +
    '[config] Locally: copy .env.example to .env and fill them in.\n' +
    '[config] On AWS: configure Elastic Beanstalk environment properties.\n' +
    '[config] Use Secrets Manager-backed DB_CREDENTIALS for AWS database authentication.\n'
  );
  process.exit(1);
}

// Test sign-in that needs no database. Local only: ignored when NODE_ENV is production, so it can't become a back door.
// The shared password lives in each person's .env (12+ characters), never in git. Blank means off.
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

    // On AWS these come from DB_CREDENTIALS; locally from DB_USER and DB_PASSWORD.
    user: dbUser,
    password: dbPassword,

    ssl: env.DB_SSL === 'true',

    // Optional path to the RDS CA bundle; with DB_SSL=true the database certificate is verified.
    sslCaPath: env.DB_SSL_CA_PATH || null,
  },

  // Optional schema-owner login used only by `npm run db:load`. Never use the RDS master password in Beanstalk.
  // Without it, the app login is used, which may lack permission to change the schema.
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

  // Optional AI triage and draft replies. Off unless AI_STUB=false and a key is set (the key comes from Secrets Manager; trimmed because pasted secrets can carry a newline).
  // dailyCap is the most model calls per 24 hours, which bounds spend.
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
