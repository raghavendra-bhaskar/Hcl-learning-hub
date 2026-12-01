import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { randomUUID } from 'node:crypto';
import { Prisma, type Progress } from '@prisma/client';

export const meRouter = Router();

meRouter.get('/', async (req, res) => {
  const me = await (prisma.user as any).findUnique({
    where: { id: req.user!.id },
    include: {
      manager:          { select: { id: true, name: true, email: true } },
      assignedManagers: { include: { manager: { select: { id: true, name: true, email: true } } } },
      progress:         true,
      badges:           true,
      certifications:   true,
    },
  });
  res.json(me);
});

meRouter.post('/avatar-done', async (req, res) => {
  const { avatar, playerName } = req.body || {};
  const data: Record<string, unknown> = { hasAvatar: true };
  if (avatar) data.avatarData = { avatar, playerName: playerName ?? null };
  await (prisma.user as any).update({ where: { id: req.user!.id }, data });
  res.json({ ok: true });
});

meRouter.get('/progress', async (req, res, next) => {
  try {
    const progress = await prisma.progress.findMany({
      where: { userId: req.user!.id },
      orderBy: { completedAt: 'desc' },
    });
    res.json(progress);
  } catch (error) { next(error); }
});

const upsertProgressSchema = z.object({
  module: z.string().min(1),
  questId: z.string().min(1),
  score: z.number().int().nonnegative(),
  totalQuestions: z.number().int().positive(),
  xpEarned: z.number().int().nonnegative(),
  completedResources: z.array(z.string().min(1)).default([]),
  correctAnswers: z.array(z.number().int().nonnegative()).default([]),
  badgeName: z.string().optional(),
}).refine(value => value.score <= value.totalQuestions && value.correctAnswers.every(index => index < value.totalQuestions), {
  message: 'Quiz score and correct answer indices must fit totalQuestions',
});

meRouter.post('/progress', async (req, res, next) => {
  const parsed = upsertProgressSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { module, questId, score, totalQuestions, xpEarned, badgeName, completedResources, correctAnswers } = parsed.data;
  const userId = req.user!.id;

  try {
    const resources = [...new Set(completedResources)];
    const answers = [...new Set(correctAnswers)];
    const resourceSql = resources.length ? Prisma.sql`ARRAY[${Prisma.join(resources)}]::text[]` : Prisma.sql`ARRAY[]::text[]`;
    const answerSql = answers.length ? Prisma.sql`ARRAY[${Prisma.join(answers)}]::integer[]` : Prisma.sql`ARRAY[]::integer[]`;
    // Merge atomically so concurrent devices cannot overwrite one another's learning.
    const [progress] = await prisma.$queryRaw<Progress[]>`
      INSERT INTO "Progress" ("id", "userId", "module", "questId", "score", "totalQuestions", "xpEarned", "completedResources", "correctAnswers", "completedAt")
      VALUES (${randomUUID()}, ${userId}, ${module}, ${questId}, ${Math.max(score, answers.length)}, ${totalQuestions}, ${xpEarned}, ${resourceSql}, ${answerSql}, NOW())
      ON CONFLICT ("userId", "module", "questId") DO UPDATE SET
        "score" = GREATEST("Progress"."score", EXCLUDED."score",
          cardinality(ARRAY(SELECT DISTINCT unnest("Progress"."correctAnswers" || EXCLUDED."correctAnswers")))),
        "totalQuestions" = EXCLUDED."totalQuestions",
        "xpEarned" = GREATEST("Progress"."xpEarned", EXCLUDED."xpEarned"),
        "completedResources" = ARRAY(SELECT DISTINCT unnest("Progress"."completedResources" || EXCLUDED."completedResources")),
        "correctAnswers" = ARRAY(SELECT DISTINCT unnest("Progress"."correctAnswers" || EXCLUDED."correctAnswers")),
        "completedAt" = CASE WHEN EXCLUDED."score" > "Progress"."score"
          OR EXCLUDED."xpEarned" > "Progress"."xpEarned"
          OR NOT "Progress"."completedResources" @> EXCLUDED."completedResources"
          OR NOT "Progress"."correctAnswers" @> EXCLUDED."correctAnswers"
          THEN NOW() ELSE "Progress"."completedAt" END
      RETURNING *
    `;

    let badge = null;
    if (badgeName) {
      badge = await prisma.badge.upsert({
        where: { userId_badgeName: { userId, badgeName } },
        create: { userId, module, badgeName },
        update: {},
      });
    }

    res.json({ progress, badge });
  } catch (error) { next(error); }
});

const setManagerSchema = z.object({
  managerEmail: z.string().email().optional().nullable(),
});

meRouter.post('/manager', async (req, res) => {
  const parsed = setManagerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const email = parsed.data.managerEmail?.toLowerCase() ?? null;
  const userId = req.user!.id;

  if (!email) {
    const user = await prisma.user.update({ where: { id: userId }, data: { managerId: null } });
    return res.json(user);
  }

  const manager = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name: email, role: 'MANAGER' },
  });

  const user = await prisma.user.update({
    where: { id: userId },
    data: { managerId: manager.id },
    include: { manager: { select: { id: true, name: true, email: true } } },
  });
  res.json(user);
});
