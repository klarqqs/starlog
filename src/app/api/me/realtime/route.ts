import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import prisma from '@/lib/prisma';
import { projectVolume } from '@/stellog/realtime-demo';
import { liveProperties, readObbaFeed, readRealSnapshot } from '@/stellog/realtime-live';

const schema = z.object({
  project: z.string().uuid().optional(),
});

/** Realtime totals for the signed-in account. The snapshot is the last 30 minutes of stored events. */
export async function GET(request: Request) {
  const { auth, query, error } = await parseRequest(request, schema);
  if (error) return error();
  if (!auth?.user?.id) return unauthorized();

  const operator =
    auth.user.role === 'operator' || auth.user.role === 'admin' || auth.user.isAdmin === true;
  const websites = await prisma.client.website.findMany({
    where: operator
      ? { deletedAt: null }
      : {
          deletedAt: null,
          OR: [
            { userId: auth.user.id },
            { team: { deletedAt: null, members: { some: { userId: auth.user.id } } } },
          ],
        },
    select: {
      id: true,
      name: true,
      kind: true,
      teamId: true,
      team: { select: { name: true } },
    },
  });
  const rows = websites.map(website => ({
    id: website.id,
    name: website.name,
    kind: website.kind,
    teamId: website.teamId,
    teamName: website.team?.name ?? website.name,
  }));
  const properties = liveProperties(rows);
  const projects = properties.map(item => ({
    id: item.id,
    name: item.name,
    volume: projectVolume(item.name),
    live: item.name === 'Obba',
  }));
  const selected = query.project ? properties.filter(item => item.id === query.project) : properties;
  const obba = properties.find(item => item.name === 'Obba');
  const demo = getConfig().demoMode;
  const mix = demo && auth.user.role === 'operator';
  const snapshot = await readRealSnapshot(selected);

  return json({
    demo,
    mix,
    projects,
    obba:
      demo && !query.project && snapshot.quiet
        ? await readObbaFeed(obba?.siteId ?? null, obba?.id ?? '')
        : [],
    snapshot,
  });
}
