import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/lib/prisma.js';
import { meRouter } from '../src/routes/me.js';
import { getCourseProgress } from '../../src/lib/courseProgress.js';

test('learning progress persists without quiz XP and merges concurrent devices without regressions', { skip: !process.env.DATABASE_URL }, async context => {
  const user = await prisma.user.create({ data: { email: `progress-test-${randomUUID()}@example.invalid`, name: 'Progress integration test' } });
  context.after(async () => { await prisma.user.delete({ where: { id: user.id } }); await prisma.$disconnect(); });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: user.id, email: user.email, name: user.name, role: 'USER', managerId: null, teamIds: [], source: 'local-user' };
    next();
  });
  app.use('/me', meRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/me/progress`;
  const save = async (data: object) => {
    const response = await fetch(base, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ module: 'test-course', questId: 'quest', score: 0, totalQuestions: 3, xpEarned: 0, ...data }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).progress;
  };
  const resourceOnly = await save({ completedResources: ['quest:resource:one'] });
  const quest = { id: 'quest', learnResources: [{ id: 'one' }, { id: 'two' }], quizQuestions: [{ correct: 'A' }, { correct: 'A' }, { correct: 'A' }] };
  assert.equal(resourceOnly.score, 0);
  assert.equal(resourceOnly.xpEarned, 0);
  assert.equal(getCourseProgress({}, [quest], { quest: resourceOnly }).percentage, 20);
  await Promise.all([
    save({ completedResources: ['quest:resource:two'], score: 1, correctAnswers: [0], xpEarned: 10 }),
    save({ score: 1, correctAnswers: [1], xpEarned: 10 }),
  ]);
  const merged = await save({});
  assert.deepEqual([...merged.completedResources].sort(), ['quest:resource:one', 'quest:resource:two']);
  assert.deepEqual([...merged.correctAnswers].sort(), [0, 1]);
  assert.equal(merged.score, 2);
  assert.equal(merged.xpEarned, 10);
  assert.equal(getCourseProgress({}, [quest], { quest: merged }).percentage, 80);
  const complete = await save({ score: 3, xpEarned: 30, correctAnswers: [0, 1, 2] });
  const replay = await save({ score: 1, correctAnswers: [0], completedResources: ['quest:resource:one'] });
  assert.equal(replay.score, 3);
  assert.equal(replay.xpEarned, 30);
  assert.equal(replay.completedAt, complete.completedAt);
  const reloaded = await (await fetch(base)).json();
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].score, 3);
  assert.equal(reloaded[0].completedResources.length, 2);
  assert.equal(getCourseProgress({}, [quest], { quest: reloaded[0] }).percentage, 100);
  const invalid = await fetch(base, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ module: 'test-course', questId: 'quest', score: 1, totalQuestions: 1, xpEarned: 0, correctAnswers: [1] }),
  });
  assert.equal(invalid.status, 400);
});
