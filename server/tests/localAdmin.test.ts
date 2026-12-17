import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureLocalAdmin, type LocalAdminCreateData } from '../src/lib/localAdmin.js';

test('creates the local admin only when the account does not exist', async () => {
  const created: LocalAdminCreateData[] = [];
  const result = await ensureLocalAdmin(true, ' Admin@Local ', 'initial-password', {
    findUser: async () => null,
    createUser: async (data) => { created.push(data); },
    hashPassword: async (password) => `hashed:${password}`,
  });

  assert.equal(result, 'created');
  assert.deepEqual(created, [{
    email: 'admin@local',
    name: 'Administrator',
    role: 'ADMIN',
    isLocalUser: true,
    passwordHash: 'hashed:initial-password',
  }]);
});

test('does not change an existing local admin on an upgrade', async () => {
  let createCalls = 0;
  let hashCalls = 0;
  const result = await ensureLocalAdmin(true, 'admin@local', 'new-deployment-password', {
    findUser: async () => ({ id: 'existing-user' }),
    createUser: async () => { createCalls += 1; },
    hashPassword: async () => { hashCalls += 1; return 'unused'; },
  });

  assert.equal(result, 'existing');
  assert.equal(createCalls, 0);
  assert.equal(hashCalls, 0);
});

test('does not create an account when local admin is disabled', async () => {
  let findCalls = 0;
  const result = await ensureLocalAdmin(false, 'admin@local', 'password', {
    findUser: async () => { findCalls += 1; return null; },
    createUser: async () => assert.fail('must not create a disabled local admin'),
    hashPassword: async () => assert.fail('must not hash a disabled local admin password'),
  });

  assert.equal(result, 'disabled');
  assert.equal(findCalls, 0);
});
