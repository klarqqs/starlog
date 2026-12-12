import prisma from '@/lib/prisma';

/** Latest website pageview, or the latest API observation, whichever the caller asks for. */
export async function latestSignal(websiteId: string, kind: 'site' | 'api'): Promise<Date | null> {
  const sql =
    kind === 'site'
      ? `select max(created_at) as "lastAt" from website_event where website_id = {{websiteId::uuid}}`
      : `select max(seen) as "lastAt"
         from (
           select max(bucket_start) as seen from api_metric_hour where website_id = {{websiteId::uuid}}
           union all
           select max(observed_at) as seen from api_metric_raw where website_id = {{websiteId::uuid}}
         ) rows`;
  const result = await prisma.rawQuery(sql, { websiteId });
  const value = result?.[0]?.lastAt;
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
