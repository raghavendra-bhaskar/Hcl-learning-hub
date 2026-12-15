import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { coursesRouter } from '../src/routes/courses.js';
import { requireRole } from '../src/middleware/requireRole.js';
import { prisma } from '../src/lib/prisma.js';
import { labSchema } from '../src/lib/courseLab.js';

test('learners can list upcoming courses and moderators can edit only assigned courses', async context => {
  const original = {
    courseFindMany: prisma.course.findMany,
    settingFindMany: prisma.setting.findMany,
    settingFindUnique: prisma.setting.findUnique,
    topicFindUnique: prisma.courseTopic.findUnique,
    topicUpdate: prisma.courseTopic.update,
  };
  context.after(() => {
    Object.assign(prisma.course, { findMany: original.courseFindMany });
    Object.assign(prisma.setting, { findMany: original.settingFindMany, findUnique: original.settingFindUnique });
    Object.assign(prisma.courseTopic, { findUnique: original.topicFindUnique, update: original.topicUpdate });
  });

  Object.assign(prisma.course, { findMany: async () => [
    { id: 'live-id', slug: 'live-course', title: 'Live Course', status: 'live' },
    { id: 'upcoming-id', slug: 'upcoming-course', title: 'Upcoming Course', status: 'coming-soon' },
  ] });
  Object.assign(prisma.setting, {
    findMany: async () => [],
    findUnique: async () => ({ value: JSON.stringify(['assigned-moderator']) }),
  });
  Object.assign(prisma.courseTopic, {
    findUnique: async () => ({ module: { week: { course: { slug: 'live-course' } } } }),
    update: async () => ({ id: 'topic-id', content: 'Updated content' }),
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const role = req.headers['x-test-role'];
    if (role === 'USER' || role === 'MODERATOR' || role === 'ADMIN') {
      req.user = { id: String(req.headers['x-test-user'] || 'test-user'), email: 'test@example.invalid', name: 'Test', role, managerId: null, teamIds: [], source: 'local-user' };
    }
    next();
  });
  app.get('/admin-only', requireRole('ADMIN'), (_req, res) => { res.json({ ok: true }); });
  app.use('/courses', coursesRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request = (path: string, role: string, user = 'test-user', method = 'GET') => fetch(`${base}${path}`, {
    method, headers: { 'Content-Type': 'application/json', 'x-test-role': role, 'x-test-user': user },
    body: method === 'PUT' ? JSON.stringify({ content: 'Updated content' }) : undefined,
  });
  const catalog = await request('/courses', 'USER');
  assert.equal(catalog.status, 200);
  const courses = await catalog.json();
  assert.ok(courses.some((course: { status: string }) => course.status === 'coming-soon'));
  assert.ok(courses.every((course: { canEdit: boolean }) => !course.canEdit));
  assert.equal((await request('/courses/topics/topic-id', 'MODERATOR', 'assigned-moderator', 'PUT')).status, 200);
  assert.equal((await request('/courses/topics/topic-id', 'MODERATOR', 'unassigned-moderator', 'PUT')).status, 403);
  assert.equal((await request('/courses/topics/topic-id', 'USER', 'test-user', 'PUT')).status, 403);
  assert.equal((await request('/admin-only', 'MODERATOR')).status, 403);
  assert.equal((await request('/admin-only', 'ADMIN')).status, 200);
});

test('one course Lab persists for admins and assigned moderators but not learners', async context => {
  const settings = new Map<string, string>([['course.moderators.live-course', JSON.stringify(['assigned-moderator'])]]);
  const original = {
    findCourse: prisma.course.findUnique, findSetting: prisma.setting.findUnique,
    findSettings: prisma.setting.findMany, upsert: prisma.setting.upsert,
  };
  context.after(() => {
    Object.assign(prisma.course, { findUnique: original.findCourse });
    Object.assign(prisma.setting, { findUnique: original.findSetting, findMany: original.findSettings, upsert: original.upsert });
  });
  Object.assign(prisma.course, { findUnique: async () => ({ id: 'course-id', slug: 'live-course', title: 'Live Course', weeks: [] }) });
  Object.assign(prisma.setting, {
    findUnique: async ({ where }: { where: { key: string } }) => settings.has(where.key) ? { value: settings.get(where.key) } : null,
    findMany: async () => [],
    upsert: async ({ where, update }: { where: { key: string }; update: { value: string } }) => { settings.set(where.key, update.value); },
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const role = req.headers['x-test-role'];
    if (role === 'USER' || role === 'MODERATOR' || role === 'ADMIN') {
      req.user = { id: String(req.headers['x-test-user'] || 'test-user'), email: 'test@example.invalid', name: 'Test', role, managerId: null, teamIds: [], source: 'local-user' };
    }
    next();
  });
  app.use('/courses', coursesRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/courses`;
  const lab = { title: 'Hands-on Lab', description: 'Coming soon', enabled: false };
  const save = (role: string, user = 'test-user', body: unknown = lab) => fetch(`${base}/course-id/lab`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'x-test-role': role, 'x-test-user': user }, body: JSON.stringify(body),
  });
  assert.equal((await save('USER')).status, 403);
  assert.equal((await save('MODERATOR', 'unassigned')).status, 403);
  assert.equal((await save('ADMIN', 'test-user', { ...lab, title: ' ' })).status, 400);
  assert.equal((await save('ADMIN')).status, 200);
  assert.equal(settings.size, 2);
  const enabled = { ...lab, enabled: true };
  assert.equal((await save('MODERATOR', 'assigned-moderator', enabled)).status, 200);
  assert.equal(settings.size, 2);
  const response = await fetch(`${base}/live-course`);
  const legacy = (await response.json()).lab;
  assert.equal(legacy.title, enabled.title);
  assert.equal(legacy.description, enabled.description);
  assert.equal(legacy.enabled, true);
  assert.deepEqual(legacy.tasks, []);
  assert.equal(new URL(legacy.launchUrl).protocol, 'https:');

  const tasks = [
    { id: 'review', title: 'Review results', instructions: 'Read the output.\nRecord an observation.' },
    { id: 'access', title: 'Access the environment', instructions: 'Sign in using your assigned account.' },
  ];
  const expanded = {
    ...legacy, durationMinutes: 45, difficulty: 'Advanced', setup: 'Use the training account.',
    overview: 'Follow the work item.', objectives: 'Review feedback.', completion: 'Sign out.',
    launchUrl: 'https://example.invalid/training', tasks,
  };
  assert.equal((await save('ADMIN', 'test-user', expanded)).status, 200);
  assert.deepEqual((await (await fetch(`${base}/live-course`)).json()).lab, expanded);
  assert.equal(settings.size, 2);

  for (const body of [
    { ...expanded, launchUrl: 'not a URL' },
    { ...expanded, launchUrl: 'javascript:alert(1)' },
    { ...expanded, launchUrl: 'https://user:password@example.invalid/' },
    { ...expanded, tasks: [tasks[0], tasks[0]] },
    { ...expanded, tasks: [{ ...tasks[0], instructions: 'x'.repeat(20001) }] },
    { ...expanded, durationMinutes: 0 },
    { ...expanded, durationMinutes: 1.5 },
    [],
  ]) {
    assert.equal((await save('ADMIN', 'test-user', body)).status, 400);
    assert.deepEqual(JSON.parse(settings.get('course.lab.course-id')!), expanded);
  }

  const changedLegacy = { ...enabled, title: 'Updated Lab' };
  assert.equal((await save('ADMIN', 'test-user', changedLegacy)).status, 200);
  assert.deepEqual((await (await fetch(`${base}/live-course`)).json()).lab, { ...expanded, ...changedLegacy });
  assert.equal((await save('MODERATOR', 'assigned-moderator', { ...expanded, tasks: [] })).status, 200);
  assert.deepEqual((await (await fetch(`${base}/live-course`)).json()).lab.tasks, []);
});

test('legacy Lab settings gain safe defaults without inventing tasks', () => {
  const legacy = { title: 'Legacy Lab', description: 'Saved instructions', enabled: false };
  const parsed = labSchema.parse(legacy);
  assert.deepEqual({ title: parsed.title, description: parsed.description, enabled: parsed.enabled }, legacy);
  assert.equal(parsed.overview, '');
  assert.equal(parsed.setup, '');
  assert.deepEqual(parsed.tasks, []);
  assert.equal(new URL(parsed.launchUrl).protocol, 'https:');
});
