import prisma from '@/lib/prisma';
import { clockLedger, isClockProject } from '@/stellog/demo-clock';
import { type LedgerEventName, ledgerExplorerUrl, ledgerTitle } from './ledger-link';

export type LedgerRow = {
  id: string;
  name: LedgerEventName;
  title: string;
  createdAt: string;
  network: string;
  asset: string;
  success: string;
  hash: string;
  url: string | null;
  amount: string;
  phone: string;
};

/** Wallet, trustline, and payment reports stored for one or more properties. */
export async function readLedger(
  websiteId: string | string[],
  start: Date,
  end: Date,
): Promise<LedgerRow[]> {
  const ids = Array.isArray(websiteId) ? websiteId : [websiteId];
  if (ids.length === 0) return [];

  const sites = await prisma.client.website.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, teamId: true, team: { select: { name: true } } },
  });
  const clockSites = sites
    .filter(site => isClockProject(site.team?.name || site.name))
    .map(site => ({
      id: site.id,
      projectId: site.teamId ?? site.id,
      name: site.team?.name || site.name,
    }));
  const clockIds = new Set(clockSites.map(site => site.id));
  const realIds = ids.filter(id => !clockIds.has(id));
  const rows = realIds.length === 0 ? [] : await prisma.rawQuery(
    `
    select e.event_id as id,
      e.event_name as name,
      e.created_at as "createdAt",
      max(case when d.data_key = 'network' then d.string_value end) as network,
      max(case when d.data_key = 'asset' then d.string_value end) as asset,
      max(case when d.data_key = 'success' then d.string_value end) as success,
      max(case when d.data_key = 'hash' then d.string_value end) as hash,
      max(case when d.data_key = 'amount' then d.string_value end) as amount,
      max(case when d.data_key = 'phone' then d.string_value end) as phone
    from website_event e
    left join event_data d on d.website_event_id = e.event_id
    where e.website_id = any({{websiteIds}}::uuid[])
      and e.event_type = 2
      and e.event_name in ('wallet_created', 'trustline_added', 'tx_received', 'tx_sent')
      and e.created_at >= {{start}}
      and e.created_at <= {{end}}
    group by e.event_id, e.event_name, e.created_at
    order by e.created_at desc
    limit 500
    `,
    { websiteIds: realIds, start, end },
    'websiteLedger',
  );

  const stored = rows.map((row: Record<string, string | Date | null>) => {
    const name = String(row.name);
    const hash = String(row.hash ?? '');
    const network = String(row.network ?? '');
    const created = row.createdAt instanceof Date ? row.createdAt : new Date(String(row.createdAt));
    return {
      id: String(row.id),
      name: name as LedgerEventName,
      title: ledgerTitle(name),
      createdAt: created.toISOString(),
      network,
      asset: String(row.asset ?? ''),
      success: String(row.success ?? ''),
      hash,
      url: ledgerExplorerUrl(network, hash),
      amount: String(row.amount ?? ''),
      phone: String(row.phone ?? ''),
    };
  });
  const sample = clockLedger(clockSites, start, end).map(row => ({
    id: row.id,
    name: row.name,
    title: ledgerTitle(row.name),
    createdAt: row.createdAt,
    network: 'mainnet',
    asset: row.asset,
    success: row.success ? 'true' : 'false',
    hash: '',
    url: null,
    amount: row.amount ?? '',
    phone: '',
  }));
  return [...stored, ...sample]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 500);
}
