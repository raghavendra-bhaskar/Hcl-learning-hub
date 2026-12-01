import { z } from 'zod';
import { prisma } from './prisma.js';

const directoryUserSchema = z.object({
  id: z.string().min(1),
  profile: z.object({
    email: z.string().trim().email().optional(),
    login: z.string().trim().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    displayName: z.string().optional(),
  }),
});

export type OktaDirectoryUser = z.infer<typeof directoryUserSchema>;
export interface OktaDirectoryConfig {
  issuer: string;
  apiToken: string;
}

export function getOktaProfileName(profile: Record<string, unknown>): string {
  const text = (...values: unknown[]) =>
    values.find((value): value is string => typeof value === 'string' && !!value.trim())?.trim() || '';
  const fullName = [
    text(profile.given_name, profile.firstName),
    text(profile.family_name, profile.lastName),
  ].filter(Boolean).join(' ');
  const name = fullName || text(profile.name, profile.displayName);
  return name.includes('@') ? '' : name;
}

export async function fetchOktaDirectoryUser(config: OktaDirectoryConfig, identifier: string) {
  const orgUrl = config.issuer.replace(/\/oauth2.*$/, '').replace(/\/$/, '');
  if (!orgUrl || !config.apiToken) throw new Error('Okta directory access is not configured');
  const response = await fetch(`${orgUrl}/api/v1/users/${encodeURIComponent(identifier)}`, {
    headers: { Authorization: `SSWS ${config.apiToken}`, Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Okta directory profile lookup failed (${response.status})`);
  return directoryUserSchema.parse(await response.json());
}

export async function upsertOktaManager(input: unknown) {
  const manager = directoryUserSchema.parse(input);
  const email = z.string().email().parse(manager.profile.email || manager.profile.login).toLowerCase();
  const name = getOktaProfileName(manager.profile);
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
  });
  if (existing?.oktaSub && existing.oktaSub !== manager.id) {
    throw new Error('Manager email is already linked to a different Okta user');
  }
  return prisma.user.upsert({
    where: existing ? { id: existing.id } : { email },
    update: { email, name: name || undefined, oktaSub: manager.id, role: existing?.role === 'ADMIN' ? 'ADMIN' : 'MANAGER' },
    create: { email, name: name || email, oktaSub: manager.id, role: 'MANAGER' },
  });
}
