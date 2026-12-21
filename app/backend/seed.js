const { createPool } = require('./db');
const { hashPassword, validPassword } = require('./password');

async function seed(pool, passwords) {
  const { admin, demo } = passwords;
  if (!validPassword(admin) || !validPassword(demo) || admin === demo) {
    throw new Error('Set distinct ADMIN_PASSWORD and DEMO_PASSWORD (12–256 bytes each)');
  }
  const hashes = await Promise.all([hashPassword(admin), hashPassword(demo)]);
  await pool.query(
    'INSERT INTO users (username, password_hash) VALUES ($1,$2),($3,$4) ON CONFLICT (username) DO NOTHING',
    ['admin', hashes[0], 'demo', hashes[1]]);
  console.log('Predefined accounts present (existing passwords unchanged).');
}
if (require.main === module) {
  const pool = createPool();
  seed(pool, { admin: process.env.ADMIN_PASSWORD, demo: process.env.DEMO_PASSWORD })
    .catch(error => { console.error('Seed failed:', error.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
module.exports = { seed };
