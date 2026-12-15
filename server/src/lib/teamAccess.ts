import { prisma } from './prisma.js';

export async function syncOktaTeamMemberships(userId: string, groupClaim: unknown) {
  const groups = new Set(
    (Array.isArray(groupClaim) ? groupClaim : [])
      .filter((group): group is string => typeof group === 'string')
      .map(group => group.trim())
      .filter(Boolean),
  );
  const teams = await prisma.team.findMany({
    where: { oktaGroup: { not: null } },
    select: { id: true, oktaGroup: true },
  });
  const matches = teams.flatMap(team => {
    return team.oktaGroup && groups.has(team.oktaGroup) ? [{ teamId: team.id }] : [];
  });
  const matchedIds = matches.map(match => match.teamId);

  await prisma.$transaction(async tx => {
    await tx.userTeam.deleteMany({
      where: {
        userId,
        source: 'OKTA',
        ...(matchedIds.length ? { teamId: { notIn: matchedIds } } : {}),
      },
    });
    for (const match of matches) {
      const current = await tx.userTeam.findUnique({
        where: { userId_teamId: { userId, teamId: match.teamId } },
        select: { source: true },
      });
      if (current?.source === 'ADMIN') continue;
      await tx.userTeam.upsert({
        where: { userId_teamId: { userId, teamId: match.teamId } },
        create: { userId, teamId: match.teamId, source: 'OKTA' },
        update: { source: 'OKTA' },
      });
    }
  });

  return matches;
}

export function processDocumentAccessWhere(role: string, teamIds: string[]) {
  if (role === 'ADMIN') return {};
  return {
    visibility: 'TEAM_ONLY',
    teamId: { in: teamIds },
  };
}
