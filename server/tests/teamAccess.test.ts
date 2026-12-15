import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Prisma } from '@prisma/client';
import { prisma } from '../src/lib/prisma.js';
import { processDocumentAccessWhere, syncOktaTeamMemberships } from '../src/lib/teamAccess.js';
import { coursesRouter } from '../src/routes/courses.js';
import { adminRouter } from '../src/routes/admin.js';

test('Okta team synchronization follows group claims and preserves admin-assigned memberships', async context => {
  const original = {
    findTeams: prisma.team.findMany,
    findMembership: prisma.userTeam.findUnique,
    upsertMembership: prisma.userTeam.upsert,
    deleteMemberships: prisma.userTeam.deleteMany,
    transaction: prisma.$transaction,
  };
  context.after(() => {
    Object.assign(prisma.team, { findMany: original.findTeams });
    Object.assign(prisma.userTeam, {
      findUnique: original.findMembership, upsert: original.upsertMembership, deleteMany: original.deleteMemberships,
    });
    Object.assign(prisma, { $transaction: original.transaction });
  });
  Object.assign(prisma.team, { findMany: async () => [
    { id: 'team-a', oktaGroup: 'HCL-LH-TeamA' },
    { id: 'team-b', oktaGroup: 'HCL-LH-TeamB' },
  ] });
  const deletions: unknown[] = [];
  const upserts: unknown[] = [];
  let protectedMembership = false;
  Object.assign(prisma.userTeam, {
    deleteMany: async (args: unknown) => { deletions.push(args); },
    findUnique: async ({ where }: { where: { userId_teamId: { teamId: string } } }) =>
      protectedMembership && where.userId_teamId.teamId === 'team-a' ? { source: 'ADMIN' } : null,
    upsert: async (args: unknown) => { upserts.push(args); },
  });
  Object.assign(prisma, {
    $transaction: async (operation: (tx: unknown) => Promise<void>) =>
      operation({ userTeam: prisma.userTeam }),
  });

  assert.deepEqual(await syncOktaTeamMemberships('user-1', ['HCL-LH-TeamA', 123]), [{ teamId: 'team-a' }]);
  assert.deepEqual(deletions[0], { where: { userId: 'user-1', source: 'OKTA', teamId: { notIn: ['team-a'] } } });
  assert.deepEqual(upserts[0], {
    where: { userId_teamId: { userId: 'user-1', teamId: 'team-a' } },
    create: { userId: 'user-1', teamId: 'team-a', source: 'OKTA' },
    update: { source: 'OKTA' },
  });

  protectedMembership = true;
  assert.deepEqual(await syncOktaTeamMemberships('user-1', ['HCL-LH-TeamA']), [{ teamId: 'team-a' }]);
  assert.equal(upserts.length, 1, 'Okta sync must not overwrite an admin-assigned membership');

  assert.deepEqual(await syncOktaTeamMemberships('user-1', []), []);
  assert.deepEqual(deletions[2], { where: { userId: 'user-1', source: 'OKTA' } });
});

test('process-document visibility permits matching teams only', () => {
  assert.deepEqual(processDocumentAccessWhere('USER', ['team-a']), {
    visibility: 'TEAM_ONLY',
    teamId: { in: ['team-a'] },
  });
  assert.deepEqual(processDocumentAccessWhere('USER', []), {
    visibility: 'TEAM_ONLY',
    teamId: { in: [] },
  });
  assert.deepEqual(processDocumentAccessWhere('ADMIN', []), {});
});

test('authenticated process catalog applies team filters in the database query', async context => {
  const original = prisma.processDocument.findMany;
  const queries: Prisma.ProcessDocumentFindManyArgs[] = [];
  const records = [
    { id: 'global', visibility: 'GLOBAL', teamId: null, isRestricted: false },
    { id: 'team-a', visibility: 'TEAM_ONLY', teamId: 'team-a', isRestricted: false },
    { id: 'team-b', visibility: 'TEAM_ONLY', teamId: 'team-b', isRestricted: false },
    { id: 'unassigned', visibility: 'TEAM_ONLY', teamId: null, isRestricted: false },
    { id: 'restricted', visibility: 'GLOBAL', teamId: null, isRestricted: true },
  ];
  context.after(() => { Object.assign(prisma.processDocument, { findMany: original }); });
  Object.assign(prisma.processDocument, {
    findMany: async (args: Prisma.ProcessDocumentFindManyArgs) => {
      queries.push(args);
      if (!args.where) return records;
      const filter = args.where as { isRestricted?: boolean; visibility?: string; teamId?: { in: string[] } };
      return records.filter(doc => {
        if (filter.isRestricted === false && doc.isRestricted) return false;
        if (filter.visibility && doc.visibility !== filter.visibility) return false;
        if (filter.teamId && (!doc.teamId || !filter.teamId.in.includes(doc.teamId))) return false;
        return true;
      });
    },
  });

  const app = express();
  app.use((req, _res, next) => {
    const role = req.headers['x-test-role'];
    if (role === 'USER' || role === 'ADMIN') {
      req.user = {
        id: 'test-user', email: 'test@example.invalid', name: 'Test', role,
        managerId: null, teamIds: role === 'ADMIN' ? [] : ['team-a'], source: 'local-user',
      };
    }
    next();
  });
  app.use('/courses', coursesRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/courses/process-docs`;

  const learnerResponse = await fetch(base, { headers: { 'x-test-role': 'USER' } });
  assert.equal(learnerResponse.status, 200);
  assert.deepEqual((await learnerResponse.json()).map((doc: { id: string }) => doc.id), ['team-a']);
  assert.deepEqual(queries[0].where, {
    isRestricted: false,
    visibility: 'TEAM_ONLY',
    teamId: { in: ['team-a'] },
  });

  const adminResponse = await fetch(base, { headers: { 'x-test-role': 'ADMIN' } });
  assert.equal(adminResponse.status, 200);
  assert.deepEqual((await adminResponse.json()).map((doc: { id: string }) => doc.id), records.map(doc => doc.id));
  assert.deepEqual(queries[1].where, {});
});

test('only admins configure teams and new process documents default to private scope', async context => {
  const original = {
    findTeams: prisma.team.findMany, findTeam: prisma.team.findUnique,
    createTeam: prisma.team.create, updateTeam: prisma.team.update, deleteTeam: prisma.team.delete,
    createDocument: prisma.processDocument.create, findDocuments: prisma.processDocument.findMany,
  };
  context.after(() => {
    Object.assign(prisma.team, {
      findMany: original.findTeams, findUnique: original.findTeam,
      create: original.createTeam, update: original.updateTeam, delete: original.deleteTeam,
    });
    Object.assign(prisma.processDocument, { create: original.createDocument, findMany: original.findDocuments });
  });
  const team = { id: 'team-a', name: 'Team A', oktaGroup: 'HCL-LH-TeamA', driveFolderId: 'drive-a' };
  const createdDocuments: Array<Record<string, unknown>> = [];
  Object.assign(prisma.team, {
    findMany: async () => [team],
    findUnique: async ({ where }: { where: { id: string } }) => where.id === team.id ? { id: team.id } : null,
    create: async ({ data }: { data: typeof team }) => ({ id: team.id, ...data }),
    update: async ({ data }: { data: typeof team }) => ({ id: team.id, ...data }),
    delete: async () => ({ id: team.id }),
  });
  Object.assign(prisma.processDocument, {
    findMany: async () => [],
    create: async ({ data }: { data: Record<string, unknown> }) => {
      createdDocuments.push(data);
      return { id: `doc-${createdDocuments.length}`, ...data };
    },
  });

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const role = req.headers['x-test-role'];
    if (role === 'USER' || role === 'ADMIN') {
      req.user = { id: 'test-user', email: 'test@example.invalid', name: 'Test', role, managerId: null, teamIds: [], source: 'local-user' };
    }
    next();
  });
  app.use('/admin', adminRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin`;
  const json = (role: string, method: string, body?: unknown) => ({
    method,
    headers: { 'Content-Type': 'application/json', 'x-test-role': role },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  assert.equal((await fetch(`${base}/teams`, json('USER', 'GET'))).status, 403);
  assert.equal((await fetch(`${base}/teams`, json('ADMIN', 'GET'))).status, 200);
  assert.equal((await fetch(`${base}/teams`, json('ADMIN', 'POST', { name: 'Team A', oktaGroup: 'HCL-LH-TeamA', driveFolderId: 'drive-a' }))).status, 201);

  const document = { title: 'Team instructions', url: 'https://example.invalid/team', teamId: team.id, visibility: 'TEAM_ONLY' };
  const created = await fetch(`${base}/process-docs`, json('ADMIN', 'POST', document));
  assert.equal(created.status, 201);
  assert.deepEqual(createdDocuments[0], {
    title: 'Team instructions', url: 'https://example.invalid/team', teamId: team.id, visibility: 'TEAM_ONLY',
    description: '', icon: 'file-text', tags: '', knowledgeText: '', order: 0, isRestricted: false, isArchived: false,
  });
  assert.equal((await fetch(`${base}/process-docs`, json('ADMIN', 'POST', { title: 'Unassigned', url: 'https://example.invalid/unassigned' }))).status, 400);
  assert.equal((await fetch(`${base}/process-docs`, json('ADMIN', 'POST', {
    ...document, visibility: 'GLOBAL',
  }))).status, 400);
  assert.equal((await fetch(`${base}/process-docs`, json('ADMIN', 'POST', {
    ...document, teamId: 'missing-team',
  }))).status, 400);
});

test('admins can assign and remove a learner from multiple teams', async context => {
  const original = {
    findTeam: prisma.team.findUnique,
    findUser: prisma.user.findUnique,
    findMembers: prisma.userTeam.findMany,
    upsertMember: prisma.userTeam.upsert,
    deleteMembers: prisma.userTeam.deleteMany,
  };
  context.after(() => {
    prisma.team.findUnique = original.findTeam;
    prisma.user.findUnique = original.findUser;
    Object.assign(prisma.userTeam, {
      findMany: original.findMembers,
      upsert: original.upsertMember,
      deleteMany: original.deleteMembers,
    });
  });
  const teams = new Set(['team-a', 'team-b']);
  const users = new Map([['learner-1', { id: 'learner-1', name: 'Learner One', email: 'learner@example.invalid', role: 'USER' }]]);
  const memberships = new Map<string, { teamId: string; userId: string; source: string }>();
  prisma.team.findUnique = async ({ where }) => teams.has(where.id) ? { id: where.id } as never : null;
  prisma.user.findUnique = async ({ where }) => users.get(where.id) as never ?? null;
  Object.assign(prisma.userTeam, {
    findMany: async ({ where }: { where: { teamId: string } }) =>
      [...memberships.values()].filter(item => item.teamId === where.teamId).map(item => ({ source: item.source, user: users.get(item.userId) })),
    upsert: async ({ where, create }: { where: { userId_teamId: { userId: string; teamId: string } }; create: { userId: string; teamId: string; source: string } }) => {
      const key = `${where.userId_teamId.userId}:${where.userId_teamId.teamId}`;
      const existing = memberships.get(key);
      const membership = existing || create;
      memberships.set(key, membership);
      return { source: membership.source, user: users.get(membership.userId) };
    },
    deleteMany: async ({ where }: { where: { teamId: string; userId: string } }) => ({
      count: memberships.delete(`${where.userId}:${where.teamId}`) ? 1 : 0,
    }),
  });

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: 'admin', email: 'admin@example.invalid', name: 'Admin', role: req.headers['x-test-role'] === 'USER' ? 'USER' : 'ADMIN', managerId: null, teamIds: [], source: 'local-user' };
    next();
  });
  app.use('/admin', adminRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin/teams`;
  const json = (method: string, body?: unknown, role = 'ADMIN') => ({
    method,
    headers: { 'Content-Type': 'application/json', 'x-test-role': role },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  assert.equal((await fetch(`${base}/team-a/members`, json('POST', { userId: 'learner-1' }))).status, 201);
  assert.equal((await fetch(`${base}/team-b/members`, json('POST', { userId: 'learner-1' }))).status, 201);
  assert.equal(memberships.size, 2, 'one learner can belong to more than one team');
  const listed = await fetch(`${base}/team-a/members`, json('GET'));
  assert.deepEqual((await listed.json()).map((member: { id: string }) => member.id), ['learner-1']);
  assert.equal((await fetch(`${base}/team-a/members/learner-1`, json('DELETE'))).status, 200);
  assert.equal(memberships.size, 1);
  assert.equal((await fetch(`${base}/team-a/members`, json('GET', undefined, 'USER'))).status, 403);
});
