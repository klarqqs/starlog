import { z } from 'zod';
import { parseRequest } from '@/lib/request';
import { badRequest, json, unauthorized } from '@/lib/response';
import prisma from '@/lib/prisma';
import { metricsWindow } from '@/stellog/operator-query';
import { readEventsBoard } from '@/stellog/events-board';

const schema = z.object({
  startAt: z.coerce.number().int(),
  endAt: z.coerce.number().int(),
  timezone: z.string().optional(),
  type: z.enum(['tx_sent', 'tx_received', 'trustline_added', 'wallet_created']).optional(),
  project: z.string().uuid().optional(),
  asset: z.enum(['USDC', 'EURC', 'XLM']).optional(),
  amountMin: z.coerce.number().optional(),
  amountMax: z.coerce.number().optional(),
  limit: z.coerce.number().int().min(1).max(30).optional(),
});

/** Stellar ledger activity for every project this account can see. */
export async function GET(request: Request) {
  const { auth, query, error } = await parseRequest(request, schema);
  if (error) return error();
  if (!auth?.user?.id) return unauthorized();

  const windowError = metricsWindow(query.startAt, query.endAt);
  if (windowError) return badRequest({ message: windowError });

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
    orderBy: { name: 'asc' },
  });

  const response = json(
    await readEventsBoard(
      websites.map(website => ({
        id: website.id,
        name: website.name,
        kind: website.kind,
        teamId: website.teamId,
        teamName: website.team?.name ?? website.name,
      })),
      new Date(query.startAt),
      new Date(query.endAt),
      {
        type: query.type ?? '',
        projectId: query.project ?? '',
        asset: query.asset ?? '',
        amountMin: query.amountMin ?? null,
        amountMax: query.amountMax ?? null,
        limit: query.limit ?? 6,
        timezone: query.timezone,
      },
    ),
  );
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
