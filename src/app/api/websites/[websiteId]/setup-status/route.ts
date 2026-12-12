import { parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { canViewWebsite } from '@/permissions';
import { latestSignal } from '@/stellog/setup-status';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, query, error } = await parseRequest(request);
  if (error) return error();

  const { websiteId } = await params;
  if (!(await canViewWebsite(auth, websiteId))) return unauthorized();

  const kind = query?.kind === 'api' ? 'api' : 'site';
  const lastAt = await latestSignal(websiteId, kind);
  return json({ lastAt: lastAt ? lastAt.toISOString() : null });
}
