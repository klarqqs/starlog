import prisma from '@/lib/prisma';
import { clockBreakdown, clockProject, clockSeries, isClockProject } from '@/stellog/demo-clock';
import { apiStatsFor, readUsageSeries, type UsagePoint, webStatsFor } from '@/stellog/operator-metrics';
import {
  type EnrollmentStatus,
  type OperatorProject,
  type PropertyKind,
  rankProjects,
} from '@/stellog/operator-report';
import { metricGrain } from '@/stellog/tenant-report';

export type ProjectProperty = {
  id: string;
  name: string;
  domain: string | null;
  kind: PropertyKind;
  status: EnrollmentStatus;
  pageviews: number;
  visitors: number;
  requests: number;
  errors: number;
  errorRate: number;
};

export type BreakdownRow = { x: string; y: number; country?: string };

export type ProjectBreakdown = {
  path: BreakdownRow[];
  entry: BreakdownRow[];
  referrer: BreakdownRow[];
  channel: BreakdownRow[];
  browser: BreakdownRow[];
  os: BreakdownRow[];
  country: BreakdownRow[];
  city: BreakdownRow[];
};

export type ProjectView = {
  project: OperatorProject;
  sites: ProjectProperty[];
  apis: ProjectProperty[];
  series: UsagePoint[];
  audience: ProjectBreakdown;
};

/** One funded project: its summary, its sites, and its APIs. */
export async function readProjectView(
  teamId: string,
  start: Date,
  end: Date,
  unit?: string,
): Promise<ProjectView | null> {
  const team = await prisma.client.team.findFirst({
    where: { id: teamId, deletedAt: null },
    select: { id: true, name: true, enrollmentStatus: true },
  });
  if (!team) return null;

  const websites = await prisma.client.website.findMany({
    where: { teamId, deletedAt: null },
    select: {
      id: true,
      name: true,
      domain: true,
      kind: true,
      enrollmentStatus: true,
    },
    orderBy: { name: 'asc' },
  });
  const ids = websites.map(website => website.id);
  const length = end.getTime() - start.getTime();
  const previousEnd = new Date(start.getTime() - 1);
  const previousStart = new Date(previousEnd.getTime() - length);
  const grain = metricGrain(start, end, unit);
  const [web, api, previousWeb, previousApi] = await Promise.all([
    webStatsFor(start, end, ids),
    apiStatsFor(start, end, grain, ids),
    webStatsFor(previousStart, previousEnd, ids),
    apiStatsFor(previousStart, previousEnd, grain, ids),
  ]);
  const status = asStatus(team.enrollmentStatus);
  const rows = websites.map(website => ({
    id: website.id,
    name: website.name,
    teamId,
    status: asStatus(website.enrollmentStatus),
    domain: website.domain,
    kind: website.kind === 'api' ? ('api' as const) : ('site' as const),
  }));
  const [project] = rankProjects([{ id: team.id, name: team.name, status }], rows, web, api, {
    status: 'all',
    previous: { web: previousWeb, api: previousApi },
  });
  const webById = new Map(web.map(row => [row.websiteId, row]));
  const apiById = new Map(api.map(row => [row.websiteId, row]));
  const properties = rows.map(website => {
    const pageviews = webById.get(website.id)?.pageviews ?? 0;
    const visitors = webById.get(website.id)?.visitors ?? 0;
    const requests = apiById.get(website.id)?.requests ?? 0;
    const errors = apiById.get(website.id)?.errors ?? 0;
    return {
      id: website.id,
      name: website.name,
      domain: website.domain,
      kind: website.kind,
      status: website.status,
      pageviews,
      visitors,
      requests,
      errors,
      errorRate: requests ? errors / requests : 0,
    };
  });

  const sites = properties.filter(property => property.kind === 'site');
  const apis = properties.filter(property => property.kind === 'api');
  const siteId = sites[0]?.id;
  const summary = project ?? emptyProject(team.id, team.name, status);
  if (!isClockProject(team.name)) {
    return {
      project: summary,
      sites,
      apis,
      series: await readUsageSeries(ids, start, end),
      audience: siteId ? await readSiteAudience(siteId, start, end) : emptyAudience(),
    };
  }

  const clocked = clockProject(summary, start, end);
  const siteShare = sites.length > 0 ? sites : [];
  const apiShare = apis.length > 0 ? apis : [];
  return {
    project: clocked,
    sites: siteShare.map((row, index) =>
      index === 0
        ? { ...row, pageviews: clocked.pageviews, visitors: clocked.visitors, requests: 0, errors: 0, errorRate: 0 }
        : { ...row, pageviews: 0, visitors: 0, requests: 0, errors: 0, errorRate: 0 },
    ),
    apis: apiShare.map((row, index) =>
      index === 0
        ? {
            ...row,
            pageviews: 0,
            visitors: 0,
            requests: clocked.requests,
            errors: clocked.errors,
            errorRate: clocked.errorRate,
          }
        : { ...row, pageviews: 0, visitors: 0, requests: 0, errors: 0, errorRate: 0 },
    ),
    series: clockSeries([team.name], start, end),
    audience: clockBreakdown(clocked.pageviews, clocked.visitors),
  };
}

const EMPTY_AUDIENCE: ProjectBreakdown = {
  path: [],
  entry: [],
  referrer: [],
  channel: [],
  browser: [],
  os: [],
  country: [],
  city: [],
};

function emptyAudience(): ProjectBreakdown {
  return EMPTY_AUDIENCE;
}

/** One row per visitor for source, browser, OS, and country. Pages can repeat a visitor. */
async function readSiteAudience(websiteId: string, start: Date, end: Date): Promise<ProjectBreakdown> {
  const params = { websiteId, start, end };
  const [path, entry, referrer, browser, os, country, city] = await Promise.all([
    grouped(
      `website_event.url_path`,
      `website_event.event_type = 1 and website_event.url_path <> ''`,
      params,
    ),
    firstPage(params),
    firstReferrer(params),
    sessionValue('browser', params),
    sessionValue('os', params),
    sessionValue('country', params),
    sessionValue('city', params, true),
  ]);
  return {
    path,
    entry,
    referrer,
    channel: channelsFrom(referrer),
    browser,
    os,
    country,
    city,
  };
}

async function grouped(expression: string, extra: string, params: Record<string, unknown>) {
  const rows = await prisma.rawQuery(
    `
    select ${expression} as x, count(distinct website_event.session_id)::int as y
    from website_event
    where website_event.website_id = {{websiteId}}::uuid
      and website_event.created_at between {{start}} and {{end}}
      and ${extra}
    group by 1
    order by y desc
    limit 100
    `,
    params,
    'projectAudienceGrouped',
  );
  return clean(rows);
}

async function firstPage(params: Record<string, unknown>) {
  const rows = await prisma.rawQuery(
    `
    select url_path as x, count(*)::int as y
    from (
      select distinct on (session_id) url_path
      from website_event
      where website_id = {{websiteId}}::uuid
        and created_at between {{start}} and {{end}}
        and event_type = 1
        and url_path <> ''
      order by session_id, created_at
    ) as pages
    group by 1
    order by y desc
    limit 100
    `,
    params,
    'projectAudienceEntry',
  );
  return clean(rows);
}

async function firstReferrer(params: Record<string, unknown>) {
  const rows = await prisma.rawQuery(
    `
    select referrer as x, count(*)::int as y
    from (
      select distinct on (session_id)
        coalesce(nullif(referrer_domain, ''), '') as referrer
      from website_event
      where website_id = {{websiteId}}::uuid
        and created_at between {{start}} and {{end}}
        and event_type = 1
      order by session_id, created_at
    ) as sources
    group by 1
    order by y desc
    limit 100
    `,
    params,
    'projectAudienceReferrer',
  );
  return clean(rows, true);
}

async function sessionValue(
  column: 'browser' | 'os' | 'country' | 'city',
  params: Record<string, unknown>,
  withCountry = false,
) {
  const rows = await prisma.rawQuery(
    `
    select session.${column} as x,
      count(distinct website_event.session_id)::int as y
      ${withCountry ? ', session.country as country' : ''}
    from website_event
    join session on session.session_id = website_event.session_id
    where website_event.website_id = {{websiteId}}::uuid
      and website_event.created_at between {{start}} and {{end}}
      and website_event.event_type = 1
      and coalesce(session.${column}, '') <> ''
    group by 1 ${withCountry ? ', 3' : ''}
    order by y desc
    limit 100
    `,
    params,
    'projectAudienceSession',
  );
  return (rows ?? [])
    .map((row: { x: unknown; y: unknown; country?: unknown }) => ({
      x: String(row.x ?? '').trim(),
      y: Number(row.y) || 0,
      ...(withCountry ? { country: String(row.country ?? '').trim() } : {}),
    }))
    .filter(row => row.x !== '');
}

function channelsFrom(referrers: BreakdownRow[]): BreakdownRow[] {
  const totals = new Map<string, number>();
  for (const row of referrers) {
    const key = channelFor(row.x);
    totals.set(key, (totals.get(key) ?? 0) + row.y);
  }
  return [...totals.entries()]
    .map(([x, y]) => ({ x, y }))
    .sort((left, right) => right.y - left.y || left.x.localeCompare(right.x));
}

function channelFor(referrer: string) {
  const host = referrer.toLowerCase();
  if (!host) return 'direct';
  if (/google\.|bing\.|duckduckgo\.|yahoo\.|baidu\.|yandex\./.test(host)) return 'organicSearch';
  if (/facebook\.|instagram\.|twitter\.|linkedin\.|reddit\.|t\.co|x\.com/.test(host)) return 'organicSocial';
  if (/youtube\.|vimeo\./.test(host)) return 'organicVideo';
  if (/mail\.|outlook\./.test(host)) return 'email';
  return 'referral';
}

function clean(rows: Array<{ x: unknown; y: unknown }> | undefined, keepBlank = false) {
  return (rows ?? [])
    .map(row => ({ x: String(row.x ?? '').trim(), y: Number(row.y) || 0 }))
    .filter(row => keepBlank || row.x !== '');
}

function asStatus(value: string): EnrollmentStatus {
  return value === 'pending' ? 'pending' : 'active';
}

function emptyProject(id: string, name: string, status: EnrollmentStatus): OperatorProject {
  return {
    id: `team:${id}`,
    type: 'team',
    name,
    status,
    properties: 0,
    pendingProperties: 0,
    sites: 0,
    apis: 0,
    websiteIds: [],
    domain: null,
    pageviews: 0,
    visitors: 0,
    requests: 0,
    errors: 0,
    errorRate: 0,
    pageviewsPrevious: 0,
    visitorsPrevious: 0,
    requestsPrevious: 0,
    pageviewsGrowth: 0,
    visitorsGrowth: 0,
    requestsGrowth: 0,
    p50: null,
    p95: null,
    p50Capped: false,
    p95Capped: false,
  };
}
