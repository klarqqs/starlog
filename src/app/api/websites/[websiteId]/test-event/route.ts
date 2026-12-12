import { parseRequest } from '@/lib/request';
import { json, notFound, unauthorized } from '@/lib/response';
import { canViewWebsite } from '@/permissions';
import prisma from '@/lib/prisma';
import { histForLatency } from '@/stellog/histogram';
import { insertObservations } from '@/stellog/metrics-store';

/** One authenticated health check, so Setup can confirm ingest without revealing a key. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, error } = await parseRequest(request);
  if (error) return error();

  const { websiteId } = await params;
  if (!(await canViewWebsite(auth, websiteId))) return unauthorized();

  const website = await prisma.client.website.findFirst({
    where: { id: websiteId, deletedAt: null },
    select: { name: true },
  });
  if (!website) return notFound();

  const now = new Date();
  await insertObservations(websiteId, [
    {
      serviceName: website.name,
      route: 'GET /health',
      statusCode: 200,
      count: 1,
      latencySumMs: 42,
      latencyMs: 42,
      hasLatency: true,
      hist: histForLatency(42, 1),
      observedAt: now,
      temporality: 'delta',
      metricName: '',
      cursor: null,
      tenantId: null,
    },
  ]);

  return json({ ok: true, observedAt: now.toISOString() });
}
