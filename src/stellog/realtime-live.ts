import prisma from '@/lib/prisma';
import { ledgerExplorerUrl } from '@/stellog/ledger-link';
import type { LiveFeedItem, LiveKind, LivePoint } from '@/stellog/realtime-demo';

export type LiveProjectRow = { id: string; name: string; volume: number; live: boolean };

export type RealSnapshot = {
  visitors: number;
  views: number;
  requestsPerMinute: number;
  events: number;
  series: LivePoint[];
  pages: Array<{ path: string; visitors: number }>;
  projects: Array<{ id: string; name: string; visitors: number }>;
  feed: LiveFeedItem[];
  quiet: boolean;
};

type WebsiteRow = {
  id: string;
  name: string;
  kind: string;
  teamId: string | null;
  teamName: string;
};

/** One site per project, plus its API id when the project has one. */
export function liveProperties(websites: WebsiteRow[]) {
  const groups = new Map<string, WebsiteRow[]>();
  for (const website of websites) {
    const key = website.teamId ?? website.id;
    const list = groups.get(key) ?? [];
    list.push(website);
    groups.set(key, list);
  }
  return [...groups.values()].map(group => {
    const site = group.find(item => item.kind === 'site') ?? group[0]!;
    const api = group.find(item => item.kind === 'api');
    return {
      id: site.teamId ?? site.id,
      name: site.teamName || site.name,
      siteId: site.id,
      apiId: api?.id ?? null,
    };
  });
}

export async function readObbaFeed(siteId: string | null, projectId: string): Promise<LiveFeedItem[]> {
  if (!siteId) return [];
  const rows = await prisma.rawQuery(
    `
    select e.event_id as id,
      e.event_name as name,
      e.event_type as type,
      e.url_path as path,
      e.created_at as "createdAt",
      s.city as city,
      s.country as country,
      max(case when d.data_key = 'asset' then nullif(d.string_value, '') end) as asset,
      max(case when d.data_key = 'amount' then nullif(d.string_value, '') end) as amount,
      max(case when d.data_key = 'hash' then nullif(d.string_value, '') end) as hash,
      max(case when d.data_key = 'network' then nullif(d.string_value, '') end) as network
    from website_event e
    left join session s on s.session_id = e.session_id
    left join event_data d on d.website_event_id = e.event_id
    where e.website_id = {{websiteId}}::uuid
      and e.created_at >= now() - interval '30 minutes'
      and (
        e.event_type = 1
        or e.event_name in ('tx_sent', 'tx_received', 'wallet_created', 'trustline_added')
      )
    group by e.event_id, e.event_name, e.event_type, e.url_path, e.created_at, s.city, s.country
    order by e.created_at desc
    limit 7
    `,
    { websiteId: siteId },
    'obbaLiveFeed',
  );
  return (rows ?? []).map((row: Record<string, unknown>) => obbaItem(row, projectId));
}

export async function readRealSnapshot(
  properties: Array<{ id: string; name: string; siteId: string; apiId: string | null }>,
): Promise<RealSnapshot> {
  const quiet = emptySnapshot();
  if (properties.length === 0) return quiet;
  const siteIds = properties.map(item => item.siteId);
  const apiIds = properties.flatMap(item => (item.apiId ? [item.apiId] : []));
  const names = new Map(properties.map(item => [item.siteId, item]));
  const [traffic, visitorsRows, requests, pages, projects, feed] = await Promise.all([
    prisma.rawQuery(
      `
      select date_trunc('minute', created_at) as minute,
        count(*) filter (where event_type = 1)::int as views,
        count(*) filter (
          where event_name in ('tx_sent', 'tx_received', 'wallet_created', 'trustline_added')
        )::int as events,
        count(distinct session_id) filter (
          where event_type = 1 and created_at >= now() - interval '5 minutes'
        )::int as visitors
      from website_event
      where website_id = any({{websiteIds}}::uuid[])
        and created_at >= now() - interval '30 minutes'
      group by 1
      order by 1
      `,
      { websiteIds: siteIds },
      'realtimeTraffic',
    ),
    prisma.rawQuery(
      `
      select count(distinct session_id)::int as visitors
      from website_event
      where website_id = any({{websiteIds}}::uuid[])
        and created_at >= now() - interval '5 minutes'
        and event_type = 1
      `,
      { websiteIds: siteIds },
      'realtimeVisitors',
    ),
    apiIds.length
      ? prisma.rawQuery(
          `
          select date_trunc('minute', observed_at) as minute,
            coalesce(sum(request_count), 0)::int as requests
          from api_metric_raw
          where website_id = any({{websiteIds}}::uuid[])
            and observed_at >= now() - interval '30 minutes'
          group by 1
          order by 1
          `,
          { websiteIds: apiIds },
          'realtimeRequests',
        )
      : Promise.resolve([]),
    prisma.rawQuery(
      `
      select url_path as path, count(distinct session_id)::int as visitors
      from website_event
      where website_id = any({{websiteIds}}::uuid[])
        and created_at >= now() - interval '30 minutes'
        and event_type = 1
        and url_path <> ''
      group by 1
      order by visitors desc
      limit 5
      `,
      { websiteIds: siteIds },
      'realtimePages',
    ),
    prisma.rawQuery(
      `
      select website_id as "websiteId", count(distinct session_id)::int as visitors
      from website_event
      where website_id = any({{websiteIds}}::uuid[])
        and created_at >= now() - interval '30 minutes'
        and event_type = 1
      group by 1
      order by visitors desc
      limit 5
      `,
      { websiteIds: siteIds },
      'realtimeProjects',
    ),
    prisma.rawQuery(
      `
      select e.event_id as id,
        e.website_id as "websiteId",
        e.event_name as name,
        e.event_type as type,
        e.url_path as path,
        e.created_at as "createdAt",
        s.city as city,
        s.country as country,
        max(case when d.data_key = 'asset' then nullif(d.string_value, '') end) as asset,
        max(case when d.data_key = 'amount' then nullif(d.string_value, '') end) as amount,
        max(case when d.data_key = 'hash' then nullif(d.string_value, '') end) as hash,
        max(case when d.data_key = 'network' then nullif(d.string_value, '') end) as network
      from website_event e
      left join session s on s.session_id = e.session_id
      left join event_data d on d.website_event_id = e.event_id
      where e.website_id = any({{websiteIds}}::uuid[])
        and e.created_at >= now() - interval '30 minutes'
        and (
          e.event_type = 1
          or e.event_name in ('tx_sent', 'tx_received', 'wallet_created', 'trustline_added')
        )
      group by e.event_id, e.website_id, e.event_name, e.event_type, e.url_path, e.created_at, s.city, s.country
      order by e.created_at desc
      limit 7
      `,
      { websiteIds: siteIds },
      'realtimeFeed',
    ),
  ]);

  const requestByMinute = new Map(
    (requests ?? []).map((row: { minute: Date | string; requests: number }) => [
      minuteKey(row.minute),
      Number(row.requests) || 0,
    ]),
  );
  const trafficByMinute = new Map(
    (traffic ?? []).map((row: { minute: Date | string; views: number; events: number; visitors: number }) => [
      minuteKey(row.minute),
      row,
    ]),
  );
  const series = Array.from({ length: 31 }, (_, index) => {
    const at = new Date(Date.now() - (30 - index) * 60_000);
    at.setSeconds(0, 0);
    const key = minuteKey(at);
    const point = trafficByMinute.get(key);
    return {
      views: Number(point?.views) || 0,
      events: Number(point?.events) || 0,
      requests: requestByMinute.get(key) ?? 0,
    };
  });
  const visitors = Number(visitorsRows?.[0]?.visitors) || 0;
  const currentKey = minuteKey(new Date());
  return {
    visitors,
    views: series.reduce((sum, point) => sum + point.views, 0),
    requestsPerMinute: requestByMinute.get(currentKey) ?? series.at(-1)?.requests ?? 0,
    events: series.reduce((sum, point) => sum + point.events, 0),
    series,
    pages: (pages ?? []).map((row: { path: string; visitors: number }) => ({
      path: String(row.path),
      visitors: Number(row.visitors) || 0,
    })),
    projects: (projects ?? []).map((row: { websiteId: string; visitors: number }) => ({
      id: names.get(String(row.websiteId))?.id ?? String(row.websiteId),
      name: names.get(String(row.websiteId))?.name ?? '',
      visitors: Number(row.visitors) || 0,
    })),
    feed: (feed ?? []).map((row: Record<string, unknown>) => {
      const project = names.get(String(row.websiteId));
      return obbaItem(row, project?.id ?? '', project?.name ?? '');
    }),
    quiet:
      series.every(point => point.views === 0 && point.requests === 0 && point.events === 0) &&
      visitors === 0,
  };
}

function emptySnapshot(): RealSnapshot {
  return {
    visitors: 0,
    views: 0,
    requestsPerMinute: 0,
    events: 0,
    series: Array.from({ length: 31 }, () => ({ views: 0, requests: 0, events: 0 })),
    pages: [],
    projects: [],
    feed: [],
    quiet: true,
  };
}

function obbaItem(row: Record<string, unknown>, projectId: string, projectName = 'Obba'): LiveFeedItem {
  const at = row.createdAt instanceof Date ? row.createdAt.getTime() : Date.parse(String(row.createdAt));
  const name = String(row.name ?? '');
  const type = Number(row.type) || 0;
  let kind: LiveKind = 'visit';
  let text = `New visitor from ${place(row)} · ${projectName} · ${String(row.path || '/')}`;
  let href = `/projects/${projectId}`;
  if (name === 'tx_sent' || name === 'tx_received') {
    kind = 'payment';
    const amount = row.amount ? `${row.amount} ${row.asset || ''}`.trim() : String(row.asset || '');
    text = `${name === 'tx_received' ? 'Payment received' : 'Payment sent'} · ${projectName}${amount ? ` · ${amount}` : ''}`;
    href = ledgerExplorerUrl(String(row.network || 'mainnet'), String(row.hash || '')) ?? href;
  } else if (name === 'wallet_created') {
    kind = 'wallet';
    text = `Wallet created · ${projectName}`;
  } else if (name === 'trustline_added') {
    kind = 'payment';
    text = `Trustline added · ${projectName}${row.asset ? ` · ${row.asset}` : ''}`;
  } else if (type !== 1 && name) {
    kind = 'api';
    text = `${projectName} API · ${name}`;
  }
  return {
    id: String(row.id),
    kind,
    text,
    projectId,
    project: projectName,
    at: Number.isFinite(at) ? at : Date.now(),
    href,
    live: projectName === 'Obba',
  };
}

function place(row: Record<string, unknown>) {
  const city = String(row.city || '').trim();
  const country = String(row.country || '').trim();
  const countryLabel = locationName(country);
  if (city && countryLabel && city.toLowerCase() !== 'unknown') return `${city}, ${countryLabel}`;
  return countryLabel;
}

function locationName(value: string) {
  if (!value || value.toLowerCase() === 'unknown' || value.toUpperCase() === 'NG') return 'Nigeria';
  return value;
}

function minuteKey(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setSeconds(0, 0);
  return date.toISOString();
}
