// Password hashing with Node's built-in crypto.scrypt (no extra library; class code stored plaintext). scrypt is slow and memory-hard,
// so a stolen user table can't be brute-forced cheaply.
// Stored format: scrypt$N$r$p$salt$hash. The cost settings travel with each hash, so they can be raised without breaking old passwords.
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

// N = 2^15 (about 32 MB per hash). A stronger setting could exhaust a small instance's memory, so we use this and rely on the login rate limit too.
const COST = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;
const MAX_MEM = 64 * 1024 * 1024; // Node's 32 MB default is just below what N=2^15 needs

// Hash a password for storage, with a fresh random salt.
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH, { ...COST, maxmem: MAX_MEM });
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

// A dummy hash: when no user matches we still verify against it, so response time doesn't reveal which emails exist.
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
  // timingSafeEqual compares in constant time, so timing doesn't leak how much of the hash matched.
  return usable && crypto.timingSafeEqual(actual, expected);
}

module.exports = { hashPassword, verifyPassword };
