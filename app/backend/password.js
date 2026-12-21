// Salted scrypt hashes; no plaintext passwords or native npm hashing add-on.
const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function validPassword(value) {
  return typeof value === 'string' && Buffer.byteLength(value, 'utf8') >= 12 &&
    Buffer.byteLength(value, 'utf8') <= 256;
}
async function hashPassword(password) {
  if (!validPassword(password)) throw new Error('Password must be 12–256 bytes');
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 64, options);
  return 'scrypt-v1$' + salt.toString('hex') + '$' + hash.toString('hex');
}
async function verifyPassword(password, encoded) {
  if (!validPassword(password) || typeof encoded !== 'string') return false;
  const match = /^scrypt-v1\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(encoded);
  if (!match) return false;
  const actual = await derive(password, Buffer.from(match[1], 'hex'), 64, options);
  return timingSafeEqual(actual, Buffer.from(match[2], 'hex'));
}
module.exports = { hashPassword, verifyPassword, validPassword };
