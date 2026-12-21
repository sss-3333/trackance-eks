// Requires an isolated PostgreSQL database called trackance_test, never RDS production.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { createPool } = require('../db');
const { migrate } = require('../migrate');
const { seed } = require('../seed');
const { createApp } = require('../server');

test('login, CRUD, user isolation, CSRF and restart persistence', { skip: process.env.RUN_DB_TESTS !== '1' }, async () => {
  assert.equal(process.env.PGDATABASE, 'trackance_test', 'Use only a dedicated test database');
  const pool = createPool();
  let runtime, server, origin;
  const adminPassword = 'integration-admin-' + randomBytes(10).toString('hex');
  const demoPassword = 'integration-demo-' + randomBytes(10).toString('hex');
  const secret = randomBytes(32).toString('hex');
  const start = async () => {
    // Bind the same origin on restart so the cookie can still be used.
    if (!origin) {
      const net = require('node:net');
      const probe = net.createServer().listen(0,'127.0.0.1');
      await once(probe,'listening');
      origin = 'http://127.0.0.1:' + probe.address().port;
      await new Promise(resolve => probe.close(resolve));
    }
    runtime = createApp({pool,sessionSecret:secret, appOrigin:origin, secure:false});
    server = runtime.app.listen(Number(new URL(origin).port),'127.0.0.1');
    await once(server,'listening');
  };
  const stop = async () => { if (server) { await new Promise(resolve => server.close(resolve)); server = null; } await runtime?.sessionStore.close(); };
  const request = (path,{method='GET',cookie,csrf,body,originOverride}={}) => fetch(origin+path,{method,headers:{
    ...(method !== 'GET' ? {Origin:originOverride || origin} : {}),
    ...(cookie ? {Cookie:cookie} : {}), ...(csrf ? {'X-CSRF-Token':csrf} : {}),
    ...(body ? {'Content-Type':'application/json'} : {})
  },body:body ? JSON.stringify(body) : undefined});
  const login = async (username,password) => {
    const res = await request('/api/login',{method:'POST',body:{username,password}});
    assert.equal(res.status,200);
    return { cookie:res.headers.get('set-cookie').split(';')[0],csrf:(await res.json()).csrfToken };
  };
  try {
    await migrate(pool);
    // Deliberately refuse to reuse a populated test DB; seed never overwrites passwords.
    const {rowCount} = await pool.query('SELECT 1 FROM users LIMIT 1');
    assert.equal(rowCount,0,'Create a fresh trackance_test database for this test');
    await seed(pool,{admin:adminPassword,demo:demoPassword});
    await start();
    assert.equal((await request('/api/projects')).status,401);
    assert.equal((await request('/api/login',{method:'POST',body:{username:'admin',password:'incorrect-password'}})).status,401);
    const admin = await login('admin',adminPassword), demo = await login('demo',demoPassword);
    const create = await request('/api/projects',{...admin,method:'POST',body:{name:'Private',client:'Test',deadline:'2027-01-01',user_id:2}});
    assert.equal(create.status,201);
    const project = await create.json();
    assert.equal(project.deadline,'2027-01-01');
    assert.deepEqual(await (await request('/api/projects',demo)).json(),[]);
    const demoCreate = await request('/api/projects',{...demo,method:'POST',body:{name:'Demo only',client:'Demo'}});
    assert.equal(demoCreate.status,201);
    const demoProject = await demoCreate.json();
    assert.equal((await request('/api/projects/'+demoProject.id,{...admin,method:'DELETE'})).status,404);
    assert.equal((await request('/api/projects/'+project.id,{...admin,method:'PATCH',originOverride:'https://untrusted.example',body:{status:'Done'}})).status,403);
    assert.equal((await request('/api/projects/'+project.id,{...demo,method:'PATCH',body:{name:'stolen'}})).status,404);
    assert.equal((await request('/api/projects/'+project.id,{...demo,method:'DELETE'})).status,404);
    assert.equal((await request('/api/projects/'+project.id,{cookie:admin.cookie,method:'PATCH',body:{status:'Done'}})).status,403);
    assert.equal((await request('/api/projects/'+project.id,{...admin,method:'PATCH',body:{status:'Done'}})).status,200);
    await stop(); await start();
    const projects = await (await request('/api/projects',admin)).json();
    assert.equal(projects[0].id,project.id);
    assert.equal(projects[0].status,'Done');
    assert.equal((await request('/api/projects/'+project.id,{...admin,method:'DELETE'})).status,204);
    assert.equal((await request('/api/projects/'+demoProject.id,{...demo,method:'DELETE'})).status,204);
    assert.equal((await request('/api/logout',{...admin,method:'POST'})).status,204);
    assert.equal((await request('/api/projects',admin)).status,401);
  } finally { await stop(); await pool.end(); }
});
