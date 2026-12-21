const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateProject } = require('../validation');
const { hashPassword, verifyPassword } = require('../password');
const { createStore } = require('../store');

test('password hashes are individually salted and verify correctly', async () => {
  const password = 'example-test-password-only';
  const [first, second] = await Promise.all([hashPassword(password), hashPassword(password)]);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('different-test-password', first), false);
  assert.equal(await verifyPassword(password, 'bad-hash'), false);
});
test('valid project input is trimmed; ownership input is ignored', () => {
  assert.deepEqual(validateProject({name:' App ', client:' Test ', user_id:99}), {name:'App',client:'Test'});
});
test('invalid project fields and empty patches are rejected', () => {
  assert.throws(() => validateProject({name:12,client:'client'}));
  assert.throws(() => validateProject({name:' ',client:'client'}));
  assert.throws(() => validateProject({status:'bad'}, true));
  assert.throws(() => validateProject({deadline:'2026-02-30'}, true));
  assert.deepEqual(validateProject({deadline:''}, true), {deadline:null});
  assert.throws(() => validateProject({user_id:2}, true));
});
test('queries constrain ownership and parameterize user data', async () => {
  const calls = [];
  const mock = { query: async (sql, params) => { calls.push({ sql, params }); return { rows:[{id:'p'}],rowCount:1 }; } };
  const store = createStore(mock);
  await store.getAll(12);
  await store.addProject(12,{name:"' OR 1=1 --",client:'A'});
  await store.updateProject(12,'uuid',{name:"x'; DROP TABLE projects;--"});
  await store.deleteProject(12,'uuid');
  assert.match(calls[0].sql,/WHERE user_id = \$1/);
  assert.equal(calls[1].params[1],12);
  assert.ok(!calls[1].sql.includes('OR 1=1'));
  for (const call of calls.slice(2)) {
    assert.match(call.sql,/WHERE id = \$1 AND user_id = \$2/);
    assert.deepEqual(call.params.slice(0,2),['uuid',12]);
    assert.ok(!call.sql.includes('DROP TABLE'));
  }
});
