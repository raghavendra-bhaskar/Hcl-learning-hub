import type { Role } from '@prisma/client';

export const APP_ROLES = [
  { name: 'hcl-learning-hub:learner', role: 'USER', label: 'Learner', description: 'Browse courses and coming-soon previews, learn, and manage personal progress and learning paths.' },
  { name: 'hcl-learning-hub:course-moderator', role: 'MODERATOR', label: 'Course Moderator', description: 'Learner access plus editing only courses assigned by an administrator. No user, platform, or team administration.' },
  { name: 'hcl-learning-hub:manager', role: 'MANAGER', label: 'Manager', description: 'Learner access plus tracking assigned learners and team progress. Course editing requires a separate course assignment.' },
  { name: 'hcl-learning-hub:admin', role: 'ADMIN', label: 'Administrator', description: 'Manage users, roles, course assignments, all courses, authentication, integrations, deployment, and platform settings.' },
] as const satisfies ReadonlyArray<{ name: string; role: Role; label: string; description: string }>;

const roleRank: Record<Role, number> = { USER: 0, MODERATOR: 1, MANAGER: 2, ADMIN: 3 };
const aliases: Record<string, Role> = {
  user: 'USER', users: 'USER', learner: 'USER',
  manager: 'MANAGER', managers: 'MANAGER',
  admin: 'ADMIN', admins: 'ADMIN',
};

export function getOktaRole(claims: Record<string, unknown>): Role {
  const names = [claims.groups, claims.roles].flatMap(value =>
    Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : []);
  return names.reduce<Role>((current, value) => {
    const name = value.trim().toLowerCase();
    const role = APP_ROLES.find(entry => entry.name === name)?.role || aliases[name] || 'USER';
    return roleRank[role] > roleRank[current] ? role : current;
  }, 'USER');
}

export function preserveHigherRole(existing: Role | undefined, incoming: Role): Role {
  return existing && roleRank[existing] > roleRank[incoming] ? existing : incoming;
}
