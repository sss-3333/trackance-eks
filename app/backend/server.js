const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { rateLimit } = require('express-rate-limit');
const prom = require('prom-client');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { createPool } = require('./db');
const { createStore } = require('./store');
const { verifyPassword, hashPassword, validPassword } = require('./password');
const { UUID, validateProject } = require('./validation');

const token = () => randomBytes(32).toString('hex');
const regenerate = req => new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
const save = req => new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
const destroy = req => new Promise((resolve, reject) => req.session.destroy(err => err ? reject(err) : resolve()));

function createApp({ pool, sessionSecret, appOrigin, secure = true, trustProxy = false }) {
  if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) throw new Error('SESSION_SECRET must have at least 32 bytes');
  if (!appOrigin || new URL(appOrigin).origin !== appOrigin) throw new Error('APP_ORIGIN must be an exact origin without trailing slash');
  if (secure && !appOrigin.startsWith('https://')) throw new Error('Production APP_ORIGIN must use HTTPS');
  const app = express();
  const store = createStore(pool);
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  const registry = new prom.Registry();
  prom.collectDefaultMetrics({ register: registry });
  const durations = new prom.Histogram({ name: 'trackance_http_request_duration_seconds', help: 'API latency', labelNames: ['method','route','status'], registers: [registry] });
  app.use((req, res, next) => {
    const end = durations.startTimer();
    res.on('finish', () => end({ method: req.method, route: req.route?.path || 'other', status: String(res.statusCode) }));
    next();
  });
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/ready', async (req, res) => {
    try {
      await pool.query('SELECT 1 FROM users LIMIT 1');
      await pool.query('SELECT 1 FROM sessions LIMIT 1');
      await pool.query('SELECT 1 FROM projects LIMIT 1');
      res.json({ status: 'ok' });
    } catch { res.status(503).json({ status: 'unavailable' }); }
  });
  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', registry.contentType).send(await registry.metrics());
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('origin') !== appOrigin) {
      return res.status(403).json({ error: 'Invalid request origin' });
    }
    next();
  });
  const cookie = { httpOnly: true, secure, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000, path: '/' };
  const sessionStore = new PgSession({ pool, tableName: 'sessions', createTableIfMissing: false });
  const sessionMiddleware = session({
    name: 'trackance.sid', secret: sessionSecret, store: sessionStore,
    resave: false, saveUninitialized: false, cookie
  });
  app.use('/api', express.json({ limit: '16kb' }), sessionMiddleware);
  const dummyHash = hashPassword(randomBytes(32).toString('hex'));
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: 'Too many login attempts; try again later' } });
  app.post('/api/login', loginLimiter, async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || username.length > 50 || !validPassword(password)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    const { rows } = await pool.query('SELECT id, username, password_hash FROM users WHERE username = $1', [username]);
    const user = rows[0];
    const matched = await verifyPassword(password, user?.password_hash || await dummyHash);
    if (!user || !matched) return res.status(401).json({ error: 'Invalid username or password' });
    await regenerate(req);
    req.session.user = { id: user.id, username: user.username };
    req.session.csrf = token();
    await save(req);
    res.json({ username: user.username, csrfToken: req.session.csrf });
  });
  const requireUser = (req, res, next) => req.session.user ? next() : res.status(401).json({ error: 'Sign in required' });
  const requireCsrf = (req, res, next) => {
    const actual = req.get('x-csrf-token');
    const expected = req.session.csrf;
    if (!actual || !expected || !/^[0-9a-f]{64}$/.test(actual) || !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) {
      return res.status(403).json({ error: 'Invalid CSRF token' });
    }
    next();
  };
  app.get('/api/me', requireUser, (req, res) => res.json({ username: req.session.user.username, csrfToken: req.session.csrf }));
  app.post('/api/logout', requireUser, requireCsrf, async (req, res) => {
    await destroy(req);
    res.clearCookie('trackance.sid', { path: '/', httpOnly: true, secure, sameSite: 'lax' });
    res.status(204).end();
  });
  app.get('/api/projects', requireUser, async (req, res) => res.json(await store.getAll(req.session.user.id)));
  app.post('/api/projects', requireUser, requireCsrf, async (req, res) => {
    let project;
    try { project = validateProject(req.body); } catch (error) { return res.status(400).json({ error: error.message }); }
    res.status(201).json(await store.addProject(req.session.user.id, project));
  });
  app.patch('/api/projects/:id', requireUser, requireCsrf, async (req, res) => {
    if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'project not found' });
    let updates;
    try { updates = validateProject(req.body, true); } catch (error) { return res.status(400).json({ error: error.message }); }
    const project = await store.updateProject(req.session.user.id, req.params.id, updates);
    if (!project) return res.status(404).json({ error: 'project not found' });
    res.json(project);
  });
  app.delete('/api/projects/:id', requireUser, requireCsrf, async (req, res) => {
    if (!UUID.test(req.params.id) || !await store.deleteProject(req.session.user.id, req.params.id)) {
      return res.status(404).json({ error: 'project not found' });
    }
    res.status(204).end();
  });
  app.use((req,res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    console.error('Request failed:', err.code || err.name);
    res.status(500).json({ error: 'Internal server error' });
  });
  return { app, sessionStore };
}

if (require.main === module) {
  const pool = createPool();
  const secure = process.env.NODE_ENV === 'production';
  const trustProxy = process.env.TRUST_PROXY_HOPS ? Number(process.env.TRUST_PROXY_HOPS) : false;
  const { app, sessionStore } = createApp({ pool, sessionSecret: process.env.SESSION_SECRET, appOrigin: process.env.APP_ORIGIN, secure, trustProxy });
  const server = app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log('Trackance backend listening'));
  for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => {
    server.close(async () => { await sessionStore.close(); await pool.end(); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  });
}
module.exports = { createApp };
