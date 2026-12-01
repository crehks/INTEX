// Password hashing with Node's built-in crypto.scrypt (no extra library; the team
// chose this on 2026-12-01 because IS 403 class code stored plaintext passwords and
// used no hashing library). scrypt is a deliberately slow, memory-hard function, so a
// stolen app_user table cannot be brute-forced cheaply.
//
// Stored format (fits app_user.password_hash varchar(255)):
//   scrypt$<N>$<r>$<p>$<salt base64url>$<hash base64url>
// The cost settings travel with each hash, so they can be raised later without
// breaking existing passwords (old hashes still verify with their own settings).
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

// N = 2^15 uses about 32 MB per hash. OWASP's stronger setting (2^17, ~128 MB) would let
// a handful of simultaneous sign-ins exhaust a small Beanstalk instance's memory, so we
// take the lower cost and rely on the login rate limit as well.
const COST = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;
const MAX_MEM = 64 * 1024 * 1024; // Node's 32 MB default is just below what N=2^15 needs

/** Hash a plain password for storage. Each call gets its own random salt. */
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH, { ...COST, maxmem: MAX_MEM });
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

// A real hash of a random value. When the email matches no active user we still verify
// against this, so "no such user" takes as long as "wrong password" and response time
// does not reveal which emails have accounts.
const dummyHashPromise = hashPassword(crypto.randomBytes(32).toString('hex'));

/**
 * Check a password against a stored hash. Always does one full scrypt computation,
 * even for a missing or malformed hash (the seed data's placeholder hashes, for one).
 * @param {string} password
 * @param {string|null|undefined} stored
 * @returns {Promise<boolean>}
 */
async function verifyPassword(password, stored) {
  let parts = typeof stored === 'string' ? stored.split('$') : [];
  const usable = parts.length === 6 && parts[0] === 'scrypt';
  if (!usable) parts = (await dummyHashPromise).split('$');

  const [, N, r, p, saltText, hashText] = parts;
  const expected = Buffer.from(hashText, 'base64url');
  const actual = await scrypt(password, Buffer.from(saltText, 'base64url'), expected.length, {
    N: Number(N), r: Number(r), p: Number(p), maxmem: MAX_MEM,
  });
  // timingSafeEqual compares in constant time; a plain === can stop at the first
  // differing byte and leak how much of the hash matched.
  return usable && crypto.timingSafeEqual(actual, expected);
}

module.exports = { hashPassword, verifyPassword };
