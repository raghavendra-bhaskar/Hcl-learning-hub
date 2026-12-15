import { z } from 'zod';

export const labSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(4000),
  enabled: z.boolean(),
  launchUrl: z.string().trim().url().max(1000).pipe(z.string().refine(value => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, 'Use an HTTPS lab URL without embedded credentials.')).default('https://ccsdevopssupport.prod.hclpnp.com/'),
  durationMinutes: z.number().int().min(1).max(1440).default(90),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Intermediate'),
  overview: z.string().trim().max(12000).default(''),
  objectives: z.string().trim().max(8000).default(''),
  setup: z.string().trim().max(12000).default(''),
  completion: z.string().trim().max(8000).default(''),
  tasks: z.array(z.object({
    id: z.string().regex(/^[a-zA-Z0-9_-]+$/).max(120),
    title: z.string().trim().min(1).max(160),
    instructions: z.string().trim().max(20000),
  }).strict()).max(100).default([]),
}).strict().refine(lab => new Set(lab.tasks.map(task => task.id)).size === lab.tasks.length,
  'Each lab task must have a unique ID.');
