import test from 'node:test';
import assert from 'node:assert/strict';
import type { Prisma, User } from '@prisma/client';
import { upsertUserFromOkta } from '../src/middleware/auth.js';
import { prisma } from '../src/lib/prisma.js';
import { getOktaProfileName, upsertOktaManager } from '../src/lib/oktaProfiles.js';
import { getOktaRole } from '../src/lib/roles.js';

function mockUsers(context: test.TestContext, methods: {
  findFirst: (args: Prisma.UserFindFirstArgs) => Promise<User | null>;
  upsert: (args: Prisma.UserUpsertArgs) => Promise<User>;
}) {
  const original = { findFirst: prisma.user.findFirst, upsert: prisma.user.upsert };
  context.after(() => { Object.assign(prisma.user, original); });
  Object.assign(prisma.user, methods);
}

function user(overrides: Partial<User> = {}): User {
  return {
    id: 'manager-local-id', email: 'manager@example.com', name: 'manager@example.com',
    oktaSub: null, role: 'MANAGER', managerId: null, passwordHash: null,
    isLocalUser: false, hasAvatar: false, avatarData: null,
    createdAt: new Date(), updatedAt: new Date(), ...overrides,
  };
}

test('first Okta login links the existing email and refreshes the manager profile in place', async context => {
  let record = user({ email: 'Manager@Example.com' });
  mockUsers(context, { findFirst: async (args) => {
    assert.deepEqual(args.where, { email: { equals: 'manager@example.com', mode: 'insensitive' } });
    return record;
  }, upsert: async (args) => {
    assert.deepEqual(args.where, { id: 'manager-local-id' });
    assert.equal(args.update.role, undefined);
    record = { ...record, email: String(args.update.email), name: String(args.update.name), oktaSub: String(args.update.oktaSub) };
    return record;
  } });
  const result = await upsertUserFromOkta({
    email: ' MANAGER@example.com ', sub: 'okta-manager-id',
    given_name: ' Leila ', family_name: ' Ezeddin ', preferred_username: 'manager@example.com',
  });
  assert.equal(result.id, 'manager-local-id');
  assert.equal(result.role, 'MANAGER');
  assert.equal(result.email, 'manager@example.com');
  assert.equal(result.name, 'Leila Ezeddin');
  assert.equal(result.oktaSub, 'okta-manager-id');
});

test('profile refresh supports firstName/lastName and preserves names and admin roles when absent', async context => {
  const record = user({ role: 'ADMIN', name: 'Existing Name', oktaSub: 'okta-manager-id' });
  const updates: Prisma.UserUpdateInput[] = [];
  mockUsers(context, { findFirst: async () => record, upsert: async (args) => {
    updates.push(args.update);
    return record;
  } });
  await upsertUserFromOkta({ email: record.email, sub: record.oktaSub, firstName: 'Leila', lastName: 'Ezeddin', groups: ['managers'] });
  await upsertUserFromOkta({ email: record.email, sub: record.oktaSub, preferred_username: record.email });
  assert.equal(updates[0].name, 'Leila Ezeddin');
  assert.equal(updates[0].role, undefined);
  assert.equal(updates[1].name, undefined);
});

test('later learner logins do not overwrite an authenticated manager name with their email', async context => {
  const manager = user({ name: 'Leila Ezeddin', oktaSub: 'okta-manager-id' });
  mockUsers(context, { findFirst: async () => null, upsert: async (args) => {
    if (args.where.email === manager.email) {
      assert.equal(args.update.name, undefined);
      return manager;
    }
    assert.equal(args.create.managerId, manager.id);
    return user({ id: 'learner-id', email: 'learner@example.com', role: 'USER', managerId: manager.id });
  } });
  let assignment: Prisma.UserManagerUpsertArgs | undefined;
  const originalAssignmentUpsert = prisma.userManager.upsert;
  context.after(() => { prisma.userManager.upsert = originalAssignmentUpsert; });
  Object.assign(prisma.userManager, { upsert: async (args: Prisma.UserManagerUpsertArgs) => {
    assignment = args;
    return { userId: 'learner-id', managerId: manager.id, assignedAt: new Date() };
  } });
  await upsertUserFromOkta({ email: 'learner@example.com', sub: 'okta-learner-id', manager: manager.email });
  assert.deepEqual(assignment?.create, { userId: 'learner-id', managerId: manager.id });
});

test('invalid identity claims and an email linked to another Okta subject cannot write users', async context => {
  const lookup = context.mock.fn(async () => user({ oktaSub: 'other-okta-id' }));
  const write = context.mock.fn(async () => { throw new Error('Unexpected write'); });
  mockUsers(context, { findFirst: lookup, upsert: write });
  for (const email of [undefined, '', 'not-an-email']) {
    await assert.rejects(upsertUserFromOkta({ email, sub: 'okta-id' }));
  }
  await assert.rejects(upsertUserFromOkta({ email: 'manager@example.com', sub: '' }));
  assert.equal(lookup.mock.callCount(), 0);
  await assert.rejects(
    upsertUserFromOkta({ email: 'manager@example.com', sub: 'okta-id' }),
    /already linked to a different Okta user/,
  );
  assert.equal(write.mock.callCount(), 0);
});

test('learner login resolves the existing manager directory profile and links its Okta source', async context => {
  let manager = user();
  mockUsers(context, {
    findFirst: async args => {
      const where = args.where?.email;
      return typeof where === 'object' && where.equals === manager.email ? manager : null;
    },
    upsert: async args => {
      if (args.where.id === manager.id) {
        assert.equal(args.update.role, 'MANAGER');
        manager = { ...manager, name: String(args.update.name), oktaSub: String(args.update.oktaSub) };
        return manager;
      }
      assert.equal(args.create.managerId, manager.id);
      return user({ id: 'learner-id', email: 'learner@example.com', role: 'USER', managerId: manager.id });
    },
  });
  const original = prisma.userManager.upsert;
  context.after(() => { prisma.userManager.upsert = original; });
  Object.assign(prisma.userManager, { upsert: async () => ({ userId: 'learner-id', managerId: manager.id, assignedAt: new Date() }) });
  const lookup = context.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://okta.example.invalid/api/v1/users/manager%40example.com');
    return Response.json({
      id: 'okta-manager-id',
      profile: { email: manager.email, firstName: 'Leila', lastName: 'Ezeddin' },
    });
  });
  await upsertUserFromOkta(
    { email: 'learner@example.com', sub: 'okta-learner-id', manager: manager.email },
    { issuer: 'https://okta.example.invalid/oauth2/default', apiToken: 'test-token' },
  );
  assert.equal(lookup.mock.callCount(), 1);
  assert.equal(manager.name, 'Leila Ezeddin');
  assert.equal(manager.oktaSub, 'okta-manager-id');
  assert.equal(manager.id, 'manager-local-id');
});

test('directory manager sync handles displayName-only profiles without erasing names or admin access', async context => {
  const manager = user({ role: 'ADMIN', name: 'Existing Manager', oktaSub: 'okta-manager-id' });
  const updates: Prisma.UserUpdateInput[] = [];
  mockUsers(context, {
    findFirst: async () => manager,
    upsert: async args => { updates.push(args.update); return manager; },
  });
  await upsertOktaManager({ id: manager.oktaSub, profile: { email: manager.email, displayName: 'Leila Ezeddin' } });
  await upsertOktaManager({ id: manager.oktaSub, profile: { email: manager.email } });
  assert.equal(updates[0].name, 'Leila Ezeddin');
  assert.equal(updates[0].role, 'ADMIN');
  assert.equal(updates[1].name, undefined);
  assert.equal(getOktaProfileName({ name: manager.email }), '');
  await assert.rejects(
    upsertOktaManager({ id: 'other-okta-manager', profile: { email: manager.email } }),
    /already linked to a different Okta user/,
  );
});

test('directory failures retain the manager assignment and warn without blocking learner login', async context => {
  const manager = user({ name: 'Existing Manager' });
  mockUsers(context, { findFirst: async () => null, upsert: async args => {
    if (args.where.email === manager.email) {
      assert.equal(args.update.name, undefined);
      return manager;
    }
    return user({ id: 'learner-id', managerId: manager.id });
  } });
  const original = prisma.userManager.upsert;
  context.after(() => { prisma.userManager.upsert = original; });
  Object.assign(prisma.userManager, { upsert: async () => ({ userId: 'learner-id', managerId: manager.id, assignedAt: new Date() }) });
  context.mock.method(globalThis, 'fetch', async () => new Response('', { status: 403 }));
  const warning = context.mock.method(console, 'warn', () => {});
  const result = await upsertUserFromOkta(
    { email: 'learner@example.com', sub: 'okta-learner-id', manager: manager.email },
    { issuer: 'https://okta.example.invalid', apiToken: 'test-token' },
  );
  assert.equal(result.managerId, manager.id);
  assert.ok(warning.mock.calls.some(call => String(call.arguments[0]).includes('directory profile lookup failed')));
});

test('Okta roles use exact app names and never promote unrelated admin/manager groups', async context => {
  assert.equal(getOktaRole({ groups: ['hcl-learning-hub:learner'] }), 'USER');
  assert.equal(getOktaRole({ roles: ['hcl-learning-hub:course-moderator'] }), 'MODERATOR');
  assert.equal(getOktaRole({ groups: ['hcl-learning-hub:manager', 'hcl-learning-hub:course-moderator'] }), 'MANAGER');
  assert.equal(getOktaRole({ roles: [' HCL-LEARNING-HUB:ADMIN '] }), 'ADMIN');
  assert.equal(getOktaRole({ groups: ['other-app-admins', 'password-manager', null, 42] }), 'USER');
  assert.equal(getOktaRole({ groups: ['admins'] }), 'ADMIN');
  const record = user({ role: 'MANAGER' });
  mockUsers(context, { findFirst: async () => record, upsert: async args => {
    assert.equal(args.update.role, undefined);
    return record;
  } });
  await upsertUserFromOkta({ email: record.email, sub: 'okta-manager-id', roles: ['hcl-learning-hub:course-moderator'] });
});
