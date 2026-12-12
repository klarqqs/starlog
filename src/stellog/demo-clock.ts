import {
  dailyVolume,
  demoPoint,
  HISTORY_DAYS,
  hourlySeries,
  ledgerDay,
  projectLatency,
  trendTarget,
  type LedgerType,
} from '@/stellog/demo-series';
import type { OperatorProject } from '@/stellog/operator-report';
import type { Audience, MetricRow } from '@/stellog/project-traffic';
import type { UsagePoint } from '@/stellog/operator-metrics';

const PAGE_SHARE = [
  ['/', 0.38],
  ['/pricing', 0.2],
  ['/accounts', 0.18],
  ['/docs', 0.14],
  ['/blog', 0.1],
] as const;

const REFERRER_SHARE = [
  ['google.com', 0.5],
  ['stellar.org', 0.23],
  ['github.com', 0.16],
  ['duckduckgo.com', 0.11],
] as const;

const BROWSER_SHARE = [
  ['chrome', 0.54],
  ['safari', 0.2],
  ['firefox', 0.15],
  ['edge', 0.11],
] as const;

const OS_SHARE = [
  ['Mac OS', 0.41],
  ['Windows', 0.33],
  ['iOS', 0.16],
  ['Android', 0.1],
] as const;

const COUNTRY_SHARE = [
  ['US', 0.35],
  ['NG', 0.16],
  ['GB', 0.12],
  ['DE', 0.09],
  ['BR', 0.08],
] as const;

const CITY_SHARE: Array<[string, string, number]> = [
  ['New York', 'US', 0.22],
  ['Lagos', 'NG', 0.16],
  ['London', 'GB', 0.12],
  ['Berlin', 'DE', 0.09],
  ['Sao Paulo', 'BR', 0.08],
];

const CHANNEL_SHARE = [
  ['Organic search', 0.62],
  ['Referral', 0.28],
  ['Direct', 0.1],
] as const;

/** Seeded sample projects. Obba stays on the collector. */
export function isClockProject(name: string) {
  const trimmed = name.trim();
  return trimmed !== 'Obba' && dailyVolume(trimmed) > 0;
}

export type ClockLedgerEvent = {
  id: string;
  name: LedgerType;
  projectId: string;
  project: string;
  websiteId: string;
  asset: string;
  amount: string | null;
  createdAt: string;
  success: boolean;
};

/** Ledger rows for sample projects. The same clock returns the same rows. Obba is skipped. */
export function clockLedger(
  sites: Array<{ id: string; projectId: string; name: string }>,
  start: Date,
  end: Date,
  now = new Date(),
): ClockLedgerEvent[] {
  const rows: ClockLedgerEvent[] = [];
  for (const site of sites) {
    const name = site.name.trim();
    if (!isClockProject(name)) continue;
    for (const day of eachDay(start, end)) {
      const index = dayIndex(day, now);
      if (index < HISTORY_DAYS - 60 || index >= HISTORY_DAYS) continue;
      ledgerDay(name, index, HISTORY_DAYS, now).forEach((event, order) => {
        if (event.at.getTime() < start.getTime() || event.at.getTime() > end.getTime()) return;
        if (event.at.getTime() > now.getTime()) return;
        rows.push({
          id: `clk-${site.id}-${event.hashIndex}-${order}`,
          name: event.type,
          projectId: site.projectId,
          project: name,
          websiteId: site.id,
          asset: event.asset,
          amount: event.amount,
          createdAt: event.at.toISOString(),
          success: event.success,
        });
      });
    }
  }
  return rows.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function clockProject(project: OperatorProject, start: Date, end: Date, now = new Date()): OperatorProject {
  if (!isClockProject(project.name)) return project;
  const name = project.name.trim();
  const totals = clockTotals(name, start, end, now);
  const trend = trendTarget(name);
  const views = paced(totals.pageviews, trend);
  const people = paced(totals.visitors, trend);
  const calls = paced(totals.requests, trend);
  const latency = projectLatency(name);
  return {
    ...project,
    pageviews: views.current,
    visitors: people.current,
    requests: calls.current,
    errors: totals.errors,
    errorRate: calls.current === 0 ? 0 : totals.errors / calls.current,
    pageviewsPrevious: views.previous,
    visitorsPrevious: people.previous,
    requestsPrevious: calls.previous,
    pageviewsGrowth: views.growth,
    visitorsGrowth: people.growth,
    requestsGrowth: calls.growth,
    p50: latency.p50,
    p95: latency.p95,
    p50Capped: false,
    p95Capped: false,
  };
}

export function clockSeries(names: string[], start: Date, end: Date, now = new Date()): UsagePoint[] {
  const projects = names.map(name => name.trim()).filter(isClockProject);
  if (projects.length === 0) return [];
  const hourly = end.getTime() - start.getTime() <= 2 * 24 * 60 * 60 * 1000;
  const points = new Map<string, UsagePoint>();
  for (const name of projects) {
    for (const day of eachDay(start, end)) {
      const index = dayIndex(day, now);
      if (index < 0 || index >= HISTORY_DAYS) continue;
      const scale = dayScale(day, now);
      if (scale <= 0) continue;
      if (!hourly) {
        const point = demoPoint(name, demoIndex(name), 'both', index, now);
        addPoint(points, dayKey(day), scalePoint(point, scale));
        continue;
      }
      const hours = hourlySeries(name, demoIndex(name), 'both', index, now);
      hours.requests.forEach((requests, hour) => {
        const at = hourStamp(day, hour);
        if (at.getTime() > now.getTime()) return;
        const hourScale = utcDay(day) === utcDay(now) && hour === now.getUTCHours() ? minuteScale(now) : 1;
        addPoint(points, hourKey(at), {
          pageviews: Math.round((hours.pageviews[hour] ?? 0) * hourScale),
          requests: Math.round(requests * hourScale),
          errors: Math.round((hours.errors[hour] ?? 0) * hourScale),
          visitors: 0,
        });
      });
    }
  }
  return [...points.values()]
    .map(point => ({
      t: point.t,
      site: point.site,
      api: point.api,
      visitors: Math.max(point.site === 0 ? 0 : 1, Math.round(point.site * 0.42)),
    }))
    .sort((left, right) => left.t.localeCompare(right.t));
}

export function clockSparks(name: string, end: Date, days = 14, now = new Date()) {
  const trimmed = name.trim();
  if (!isClockProject(trimmed)) return [];
  const start = new Date(utcDay(end) - (days - 1) * 86_400_000);
  return eachDay(start, end).map(day => {
    const index = dayIndex(day, now);
    if (index < 0 || index >= HISTORY_DAYS) return 0;
    const point = demoPoint(trimmed, demoIndex(trimmed), 'both', index, now);
    return Math.round(point.requests * dayScale(day, now));
  });
}

export function clockAudience(pageviews: number, visitors: number): Audience {
  return {
    path: shares(PAGE_SHARE, pageviews),
    referrer: shares(REFERRER_SHARE, pageviews),
    browser: shares(BROWSER_SHARE, visitors),
    country: shares(COUNTRY_SHARE, visitors),
  };
}

export function clockBreakdown(pageviews: number, visitors: number) {
  const audience = clockAudience(pageviews, visitors);
  return {
    path: audience.path,
    entry: audience.path,
    referrer: audience.referrer,
    channel: shares(CHANNEL_SHARE, pageviews),
    browser: audience.browser,
    os: shares(OS_SHARE, visitors),
    country: audience.country,
    city: CITY_SHARE.map(([city, country, weight]) => ({
      x: city,
      y: Math.max(1, Math.round(visitors * weight)),
      country,
    })),
  };
}

export function mergeSeries(real: UsagePoint[], sample: UsagePoint[]): UsagePoint[] {
  const points = new Map<string, UsagePoint>();
  for (const point of [...real, ...sample]) {
    const previous = points.get(point.t);
    points.set(
      point.t,
      previous
        ? {
            t: point.t,
            site: previous.site + point.site,
            visitors: previous.visitors + point.visitors,
            api: previous.api + point.api,
          }
        : { ...point },
    );
  }
  return [...points.values()].sort((left, right) => left.t.localeCompare(right.t));
}

export function mergeAudience(real: Audience, sample: Audience): Audience {
  return {
    path: mergeRows(real.path, sample.path),
    referrer: mergeRows(real.referrer, sample.referrer),
    browser: mergeRows(real.browser, sample.browser),
    country: mergeRows(real.country, sample.country),
  };
}

function clockTotals(name: string, start: Date, end: Date, now: Date) {
  let pageviews = 0;
  let requests = 0;
  let errors = 0;
  for (const day of eachDay(start, end)) {
    const index = dayIndex(day, now);
    if (index < 0 || index >= HISTORY_DAYS) continue;
    const scale = dayScale(day, now);
    if (scale <= 0) continue;
    const point = demoPoint(name, demoIndex(name), 'both', index, now);
    pageviews += Math.round(point.pageviews * scale);
    requests += Math.round(point.requests * scale);
    errors += Math.round(point.errors * scale);
  }
  const visitors = pageviews === 0 ? 0 : Math.max(1, Math.round(pageviews * 0.42));
  return { pageviews, visitors, requests, errors };
}

function paced(current: number, trend: number) {
  if (current <= 0) return { current: 0, previous: 0, growth: null as number | null };
  const previous = Math.max(1, Math.round(current / (1 + trend)));
  return { current, previous, growth: trend };
}

function scalePoint(point: { pageviews: number; requests: number; errors: number }, scale: number) {
  return {
    pageviews: Math.round(point.pageviews * scale),
    requests: Math.round(point.requests * scale),
    errors: Math.round(point.errors * scale),
    visitors: 0,
  };
}

function addPoint(
  points: Map<string, UsagePoint>,
  key: string,
  point: { pageviews: number; requests: number; visitors: number },
) {
  const previous = points.get(key);
  points.set(key, {
    t: key,
    site: (previous?.site ?? 0) + point.pageviews,
    visitors: (previous?.visitors ?? 0) + point.visitors,
    api: (previous?.api ?? 0) + point.requests,
  });
}

function shares(rows: readonly (readonly [string, number])[], total: number): MetricRow[] {
  if (total <= 0) return [];
  return rows.map(([x, weight]) => ({ x, y: Math.max(1, Math.round(total * weight)) }));
}

function mergeRows(real: MetricRow[], sample: MetricRow[]) {
  const totals = new Map<string, number>();
  for (const row of [...real, ...sample]) totals.set(row.x, (totals.get(row.x) ?? 0) + row.y);
  return [...totals.entries()]
    .map(([x, y]) => ({ x, y }))
    .sort((left, right) => right.y - left.y)
    .slice(0, 8);
}

function eachDay(start: Date, end: Date) {
  const days: Date[] = [];
  let cursor = utcDay(start);
  const last = utcDay(end);
  while (cursor <= last) {
    days.push(new Date(cursor));
    cursor += 86_400_000;
  }
  return days;
}

function dayIndex(day: Date, now: Date) {
  return HISTORY_DAYS - 1 - Math.round((utcDay(now) - utcDay(day)) / 86_400_000);
}

function dayScale(day: Date, now: Date) {
  if (utcDay(day) > utcDay(now)) return 0;
  if (utcDay(day) < utcDay(now)) return 1;
  return Math.max(0.04, Math.min(1, (now.getTime() - utcDay(now)) / 86_400_000));
}

function minuteScale(now: Date) {
  return Math.max(0.08, now.getUTCMinutes() / 60);
}

function utcDay(date: Date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function dayKey(day: Date) {
  return new Date(utcDay(day)).toISOString().slice(0, 10);
}

function hourStamp(day: Date, hour: number) {
  const stamp = new Date(utcDay(day));
  stamp.setUTCHours(hour, 0, 0, 0);
  return stamp;
}

function hourKey(stamp: Date) {
  return stamp.toISOString().replace('.000Z', 'Z').replace(/:\d\dZ$/, ':00Z');
}

function demoIndex(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return hash % 25;
}
