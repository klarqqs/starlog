import prisma from '@/lib/prisma';
import { clockLedger, isClockProject, type ClockLedgerEvent } from '@/stellog/demo-clock';
import { sqlTimezone } from '@/stellog/project-window';

const LEDGER = ['tx_sent', 'tx_received', 'trustline_added', 'wallet_created'] as const;

export type LedgerName = (typeof LEDGER)[number];

export type EventsWebsite = {
  id: string;
  name: string;
  kind: string;
  teamId: string | null;
  teamName: string;
};

export type EventsFilter = {
  type: LedgerName | '';
  projectId: string;
  asset: string;
  amountMin: number | null;
  amountMax: number | null;
  limit: number;
  timezone?: string;
};

export type EventsRecent = {
  id: string;
  name: LedgerName;
  projectId: string;
  project: string;
  asset: string;
  amount: string | null;
  phone: string;
  createdAt: string;
};

export type EventsBoard = {
  events: number;
  payments: number;
  wallets: number;
  succeeded: number;
  previous: { events: number; payments: number; wallets: number; succeeded: number };
  series: Array<{ day: string; events: number; payments: number; trustlines: number; wallets: number }>;
  types: Array<{ name: LedgerName; count: number }>;
  projects: Array<{ id: string; name: string; count: number }>;
  recent: EventsRecent[];
  choices: { projects: Array<{ id: string; name: string }>; assets: string[] };
};

/** One ledger property per project, preferring the site so wallets match Overview. */
export function ledgerProperties(websites: EventsWebsite[]) {
  const groups = new Map<string, EventsWebsite[]>();
  for (const website of websites) {
    const key = website.teamId ?? website.id;
    const list = groups.get(key) ?? [];
    list.push(website);
    groups.set(key, list);
  }
  return [...groups.values()].map(group => group.find(item => item.kind === 'site') ?? group[0]!);
}

export async function readEventsBoard(
  websites: EventsWebsite[],
  start: Date,
  end: Date,
  filter: EventsFilter,
): Promise<EventsBoard> {
  const properties = ledgerProperties(websites);
  const choices = {
    projects: properties
      .map(website => ({ id: website.teamId ?? website.id, name: website.teamName || website.name }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    assets: ['USDC', 'EURC', 'XLM'],
  };
  const selected = filter.projectId
    ? properties.filter(website => (website.teamId ?? website.id) === filter.projectId)
    : properties;
  const length = end.getTime() - start.getTime();
  const previousEnd = new Date(start.getTime() - 1);
  const previousStart = new Date(previousEnd.getTime() - length);
  const empty = {
    events: 0,
    payments: 0,
    wallets: 0,
    succeeded: 0,
    previous: { events: 0, payments: 0, wallets: 0, succeeded: 0 },
    series: [],
    types: [],
    projects: [],
    recent: [],
    choices,
  };
  if (selected.length === 0) return empty;

  const names = new Map(
    selected.map(website => [website.id, { id: website.teamId ?? website.id, name: website.teamName || website.name }]),
  );
  const clockSites = selected
    .filter(website => isClockProject(website.teamName || website.name))
    .map(website => ({
      id: website.id,
      projectId: website.teamId ?? website.id,
      name: website.teamName || website.name,
    }));
  const realIds = selected
    .filter(website => !isClockProject(website.teamName || website.name))
    .map(website => website.id);
  const [current, previous] = await Promise.all([
    realIds.length ? readWindow(realIds, start, end, filter) : Promise.resolve(emptyWindow()),
    realIds.length
      ? readWindow(realIds, previousStart, previousEnd, { ...filter, limit: 1 })
      : Promise.resolve(emptyWindow()),
  ]);
  const clockCurrent = kept(clockLedger(clockSites, start, end), filter);
  const clockPrevious = kept(clockLedger(clockSites, previousStart, previousEnd), filter);
  const recent = [...current.recent.map(row => ({
    id: row.id,
    name: row.name,
    projectId: names.get(row.websiteId)?.id ?? row.websiteId,
    project: names.get(row.websiteId)?.name ?? '',
    asset: row.asset,
    amount: row.amount,
    phone: row.phone,
    createdAt: row.createdAt,
  })), ...clockCurrent.map(row => ({
    id: row.id,
    name: row.name,
    projectId: row.projectId,
    project: row.project,
    asset: row.asset,
    amount: row.amount,
    phone: '',
    createdAt: row.createdAt,
  }))]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, filter.limit);
  return {
    events: current.events + clockCurrent.length,
    payments: current.payments + clockCurrent.filter(row => row.name === 'tx_sent' || row.name === 'tx_received').length,
    wallets: current.wallets + clockCurrent.filter(row => row.name === 'wallet_created').length,
    succeeded: current.succeeded + clockCurrent.filter(row => row.success).length,
    previous: {
      events: previous.events + clockPrevious.length,
      payments: previous.payments + clockPrevious.filter(row => row.name === 'tx_sent' || row.name === 'tx_received').length,
      wallets: previous.wallets + clockPrevious.filter(row => row.name === 'wallet_created').length,
      succeeded: previous.succeeded + clockPrevious.filter(row => row.success).length,
    },
    series: mergeSeries(current.series, seriesOf(clockCurrent, filter.timezone)),
    types: mergeTypes(current.types, clockCurrent),
    projects: mergeProjects(
      current.projects.map(row => ({
        id: names.get(row.websiteId)?.id ?? row.websiteId,
        name: names.get(row.websiteId)?.name ?? '',
        count: row.count,
      })),
      clockCurrent,
    ),
    recent,
    choices,
  };
}

function emptyWindow(): WindowRow {
  return { events: 0, payments: 0, wallets: 0, succeeded: 0, series: [], types: [], projects: [], recent: [] };
}

function kept(rows: ClockLedgerEvent[], filter: EventsFilter) {
  return rows.filter(row => {
    if (filter.type && row.name !== filter.type) return false;
    if (filter.asset && row.asset !== filter.asset) return false;
    const amount = row.amount == null ? null : Number(row.amount);
    if (filter.amountMin != null && (amount == null || !Number.isFinite(amount) || amount < filter.amountMin)) return false;
    if (filter.amountMax != null && (amount == null || !Number.isFinite(amount) || amount > filter.amountMax)) return false;
    return true;
  });
}

function seriesOf(rows: ClockLedgerEvent[], timezone?: string): EventsBoard['series'] {
  const days = new Map<string, EventsBoard['series'][number]>();
  for (const row of rows) {
    const day = dayStamp(new Date(row.createdAt), timezone);
    const point = days.get(day) ?? { day, events: 0, payments: 0, trustlines: 0, wallets: 0 };
    point.events += 1;
    if (row.name === 'tx_sent' || row.name === 'tx_received') point.payments += 1;
    if (row.name === 'trustline_added') point.trustlines += 1;
    if (row.name === 'wallet_created') point.wallets += 1;
    days.set(day, point);
  }
  return [...days.values()].sort((left, right) => left.day.localeCompare(right.day));
}

function mergeSeries(real: EventsBoard['series'], sample: EventsBoard['series']) {
  const days = new Map<string, EventsBoard['series'][number]>();
  for (const point of [...real, ...sample]) {
    const previous = days.get(point.day);
    days.set(
      point.day,
      previous
        ? {
            day: point.day,
            events: previous.events + point.events,
            payments: previous.payments + point.payments,
            trustlines: previous.trustlines + point.trustlines,
            wallets: previous.wallets + point.wallets,
          }
        : { ...point },
    );
  }
  return [...days.values()].sort((left, right) => left.day.localeCompare(right.day));
}

function mergeTypes(real: EventsBoard['types'], sample: ClockLedgerEvent[]) {
  const counts = new Map<LedgerName, number>();
  for (const row of real) counts.set(row.name, (counts.get(row.name) ?? 0) + row.count);
  for (const row of sample) counts.set(row.name, (counts.get(row.name) ?? 0) + 1);
  return [...counts.entries()].map(([name, count]) => ({ name, count }));
}

function mergeProjects(
  real: EventsBoard['projects'],
  sample: ClockLedgerEvent[],
) {
  const counts = new Map<string, { id: string; name: string; count: number }>();
  for (const row of real) counts.set(row.id, { ...row });
  for (const row of sample) {
    const previous = counts.get(row.projectId);
    counts.set(row.projectId, {
      id: row.projectId,
      name: previous?.name || row.project,
      count: (previous?.count ?? 0) + 1,
    });
  }
  return [...counts.values()].sort((left, right) => right.count - left.count).slice(0, 5);
}

function dayStamp(date: Date, timezone?: string) {
  const zone = timezone && timezone.toLowerCase() !== 'utc' ? timezone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return `${parts}T00:00:00Z`;
}

type WindowRow = {
  events: number;
  payments: number;
  wallets: number;
  succeeded: number;
  series: EventsBoard['series'];
  types: EventsBoard['types'];
  projects: Array<{ websiteId: string; count: number }>;
  recent: Array<{
    id: string;
    name: LedgerName;
    websiteId: string;
    asset: string;
    amount: string | null;
    phone: string;
    createdAt: string;
  }>;
};

async function readWindow(ids: string[], start: Date, end: Date, filter: EventsFilter): Promise<WindowRow> {
  const zone = sqlTimezone(filter.timezone);
  const day = prisma.getDateSQL('"createdAt"', 'day', zone);
  const rows = await prisma.rawQuery(
    `
    with raw as (
      select e.event_id as id,
        e.website_id as "websiteId",
        e.event_name as name,
        e.created_at as "createdAt",
        max(case when d.data_key = 'asset' then nullif(d.string_value, '') end) as asset,
        max(case when d.data_key = 'success' then d.string_value end) as success,
        max(case when d.data_key = 'amount' then nullif(d.string_value, '') end) as amount,
        max(case when d.data_key = 'phone' then nullif(d.string_value, '') end) as phone
      from website_event e
      left join event_data d on d.website_event_id = e.event_id
      where e.website_id = any({{websiteIds}}::uuid[])
        and e.created_at between {{start}} and {{end}}
        and e.event_type = 2
        and e.event_name in ('tx_sent', 'tx_received', 'trustline_added', 'wallet_created')
      group by e.event_id, e.website_id, e.event_name, e.created_at
    ),
    filtered as (
      select * from raw
      where ({{filterType}} = '' or name = {{filterType}})
        and ({{filterAsset}} = '' or asset = {{filterAsset}})
        and (
          {{useMin}} = 0
          or (amount ~ '^[0-9]+([.][0-9]+)?$' and amount::numeric >= {{amountMin}})
        )
        and (
          {{useMax}} = 0
          or (amount ~ '^[0-9]+([.][0-9]+)?$' and amount::numeric <= {{amountMax}})
        )
    )
    select
      (select count(*)::int from filtered) as events,
      (select count(*)::int from filtered where name in ('tx_sent', 'tx_received')) as payments,
      (select count(*)::int from filtered where name = 'wallet_created') as wallets,
      (select count(*)::int from filtered where success is distinct from 'false') as succeeded,
      (select coalesce(json_agg(json_build_object(
          'day', day, 'events', events, 'payments', payments, 'trustlines', trustlines, 'wallets', wallets
        ) order by day), '[]'::json)
        from (
          select ${day} as day,
            count(*)::int as events,
            count(*) filter (where name in ('tx_sent', 'tx_received'))::int as payments,
            count(*) filter (where name = 'trustline_added')::int as trustlines,
            count(*) filter (where name = 'wallet_created')::int as wallets
          from filtered
          group by 1
        ) days
      ) as series,
      (select coalesce(json_agg(json_build_object('name', name, 'count', count)), '[]'::json)
        from (select name, count(*)::int as count from filtered group by name) types
      ) as types,
      (select coalesce(json_agg(json_build_object('websiteId', "websiteId", 'count', count) order by count desc), '[]'::json)
        from (
          select "websiteId", count(*)::int as count
          from filtered
          group by 1
          order by count desc
          limit 5
        ) projects
      ) as projects,
      (select coalesce(json_agg(json_build_object(
          'id', id, 'name', name, 'websiteId', "websiteId", 'asset', asset, 'amount', amount, 'phone', phone, 'createdAt', "createdAt"
        ) order by "createdAt" desc), '[]'::json)
        from (
          select id, name, "websiteId", asset, amount, phone, "createdAt"
          from filtered
          order by "createdAt" desc
          limit {{rowLimit}}
        ) recent
      ) as recent
    `,
    {
      websiteIds: ids,
      start,
      end,
      filterType: filter.type,
      filterAsset: filter.asset,
      useMin: filter.amountMin == null ? 0 : 1,
      useMax: filter.amountMax == null ? 0 : 1,
      amountMin: filter.amountMin ?? 0,
      amountMax: filter.amountMax ?? 0,
      rowLimit: filter.limit,
    },
    'eventsBoard',
  );
  const row = rows?.[0] ?? {};
  return {
    events: number(row.events),
    payments: number(row.payments),
    wallets: number(row.wallets),
    succeeded: number(row.succeeded),
    series: array(row.series).map(item => ({
      day: String(item.day ?? ''),
      events: number(item.events),
      payments: number(item.payments),
      trustlines: number(item.trustlines),
      wallets: number(item.wallets),
    })),
    types: array(row.types)
      .map(item => ({ name: String(item.name) as LedgerName, count: number(item.count) }))
      .filter(item => LEDGER.includes(item.name)),
    projects: array(row.projects).map(item => ({
      websiteId: String(item.websiteId ?? ''),
      count: number(item.count),
    })),
    recent: array(row.recent).map(item => ({
      id: String(item.id ?? ''),
      name: String(item.name) as LedgerName,
      websiteId: String(item.websiteId ?? ''),
      asset: String(item.asset ?? ''),
      amount: item.amount == null || item.amount === '' ? null : String(item.amount),
      phone: item.phone == null ? '' : String(item.phone),
      createdAt: item.createdAt instanceof Date ? item.createdAt.toISOString() : String(item.createdAt ?? ''),
    })),
  };
}

function number(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function array(value: unknown): Array<Record<string, unknown>> {
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  return Array.isArray(parsed) ? parsed : [];
}
