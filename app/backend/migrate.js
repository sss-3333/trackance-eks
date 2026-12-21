const fs = require('node:fs/promises');
const path = require('node:path');
const { createPool } = require('./db');

async function migrate(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize migrations if manually executed in parallel.
    await client.query('SELECT pg_advisory_xact_lock(41982017)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT now())');
    const directory = path.join(__dirname, 'migrations');
    for (const file of (await fs.readdir(directory)).filter(f => f.endsWith('.sql')).sort()) {
      const { rowCount } = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
      if (rowCount) continue;
      await client.query(await fs.readFile(path.join(directory, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      console.log('Applied migration:', file);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
if (require.main === module) {
  const pool = createPool();
  migrate(pool).catch(error => { console.error('Migration failed:', error.message); process.exitCode = 1; }).finally(() => pool.end());
}
module.exports = { migrate };
