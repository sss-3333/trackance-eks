const { Pool } = require('pg');
const fs = require('node:fs');

function createPool() {
  const ssl = process.env.PGSSL_CA_FILE
    ? { ca: fs.readFileSync(process.env.PGSSL_CA_FILE, 'utf8'), rejectUnauthorized: true }
    : undefined;
  if (process.env.NODE_ENV === 'production' && !ssl) {
    throw new Error('PGSSL_CA_FILE is required for verified PostgreSQL TLS');
  }
  return new Pool({
    ssl,
    max: Number(process.env.PGPOOL_MAX || 5),
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });
}

module.exports = { createPool };
