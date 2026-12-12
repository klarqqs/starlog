'use client';

import { useState } from 'react';
import { useApi, useDateRange } from '@/components/hooks';
import { ApiSeriesChart } from '@/components/metrics/ApiSeriesChart';
import { formatLatency, formatRate, formatTrend } from '@/components/metrics/Fleet';
import { formatLongNumber } from '@/lib/format';

type Latency = {
  p50: number | null;
  p95: number | null;
  p50Capped: boolean;
  p95Capped: boolean;
};

type ApiPoint = { x: string; requests: number; errors: number; p95: number | null };

type TenantMetrics = Latency & {
  websiteId: string;
  unit: 'hour' | 'day';
  requests: number;
  points: ApiPoint[];
  series: Array<{ x: string; y: number }>;
  routes: Array<{ route: string; requests: number; errors: number } & Latency>;
  statuses: Array<{ statusCode: number; requests: number; share: number }>;
};

const GROUPS = [
  { id: '2xx', label: '2xx', min: 200, max: 299, color: '#3dd68c' },
  { id: '3xx', label: '3xx', min: 300, max: 399, color: 'rgba(255,255,255,0.38)' },
  { id: '4xx', label: '4xx', min: 400, max: 499, color: '#d7a15a' },
  { id: '5xx', label: '5xx', min: 500, max: 599, color: '#e07a7a' },
] as const;

export function ApiMetricsPage({ websiteId }: { websiteId: string }) {
  const { get, useQuery } = useApi();
  const { dateRange } = useDateRange();
  const unit = dateRange.unit;
  const startAt = dateRange.startDate.getTime();
  const endAt = dateRange.endDate.getTime();
  const length = endAt - startAt;

  const { data, isLoading, error } = useQuery({
    queryKey: ['api-metrics', websiteId, startAt, endAt, unit],
    queryFn: () =>
      get(`/websites/${websiteId}/api-metrics`, { startAt, endAt, unit }) as Promise<TenantMetrics>,
  });
  const previous = useQuery({
    queryKey: ['api-metrics', websiteId, startAt - length, startAt, unit],
    queryFn: () =>
      get(`/websites/${websiteId}/api-metrics`, {
        startAt: startAt - length,
        endAt: startAt - 1,
        unit,
      }) as Promise<TenantMetrics>,
  });

  return (
    <>
      {isLoading && !data && <MetricsShimmer />}
      {error && <p className="stellog-overview-note">API traffic could not be loaded.</p>}
      {data && (
        <>
          <div className="stellog-cards">
            <Stat
              label="Requests"
              value={formatLongNumber(data.requests)}
              trend={requestTrend(data.requests, previous.data?.requests)}
            />
            <Stat
              label="Error rate"
              value={data.requests ? formatRate(errorShare(data)) : '—'}
              trend={
                previous.data && previous.data.requests > 0
                  ? pointTrend(errorShare(data) * 100, errorShare(previous.data) * 100, 'pts')
                  : null
              }
            />
            <Stat
              label="p50 latency"
              value={formatLatency(data.p50, data.p50Capped)}
              trend={latencyTrend(data.p50, previous.data?.p50)}
            />
            <Stat
              label="p95 latency"
              value={formatLatency(data.p95, data.p95Capped)}
              trend={latencyTrend(data.p95, previous.data?.p95)}
            />
          </div>
          <ApiSeriesChart
            points={data.points ?? []}
            start={dateRange.startDate}
            end={dateRange.endDate}
            unit={data.unit}
          />
          <div className="stellog-api-split">
            <RoutesCard routes={data.routes} />
            <StatusCard statuses={data.statuses} total={data.requests} />
          </div>
        </>
      )}
    </>
  );
}

function Stat({ label, value, trend }: { label: string; value: string; trend?: string | null }) {
  return (
    <article className="stellog-card stellog-metric">
      <span>{label}</span>
      <p>
        <strong>{value}</strong>
        {trend && trend !== '—' && trend !== 'new' ? <em>{trend}</em> : null}
      </p>
    </article>
  );
}

function RoutesCard({ routes }: { routes: TenantMetrics['routes'] }) {
  const rows = [...routes].sort((left, right) => right.requests - left.requests).slice(0, 5);
  return (
    <section className="stellog-card stellog-table-card">
      <div className="stellog-overview-card-head">
        <h2>Routes</h2>
        <span>Top 5 by requests</span>
      </div>
      <div className="stellog-api-scroll">
        <table className="stellog-table stellog-api-routes">
          <thead>
            <tr>
              <th>Route</th>
              <th>Requests</th>
              <th>Errors</th>
              <th>p50</th>
              <th>p95</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5}>No API requests in this range.</td>
              </tr>
            )}
            {rows.map(route => {
              const parts = routeParts(route.route);
              const rate = route.requests ? route.errors / route.requests : 0;
              return (
                <tr key={route.route}>
                  <td>
                    <span className="stellog-route">
                      <i className={`stellog-method ${parts.method === 'POST' ? 'write' : ''}`}>{parts.method}</i>
                      <b className="stellog-path">{parts.path}</b>
                    </span>
                  </td>
                  <td>{formatLongNumber(route.requests)}</td>
                  <td>{route.requests ? formatRate(rate) : '—'}</td>
                  <td>{formatLatency(route.p50, route.p50Capped)}</td>
                  <td>{formatLatency(route.p95, route.p95Capped)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function StatusCard({
  statuses,
  total,
}: {
  statuses: TenantMetrics['statuses'];
  total: number;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="stellog-card">
      <div className="stellog-overview-card-head">
        <h2>Status codes</h2>
        <span>Click a group</span>
      </div>
      <div className="stellog-status-list">
        {total === 0 && <p className="stellog-empty">No API requests in this range.</p>}
        {GROUPS.map(group => {
          const codes = statuses
            .filter(status => status.statusCode >= group.min && status.statusCode <= group.max)
            .sort((left, right) => left.statusCode - right.statusCode);
          const requests = codes.reduce((sum, status) => sum + status.requests, 0);
          const share = total ? requests / total : 0;
          const expanded = open === group.id;
          return (
            <div key={group.id}>
              <button
                type="button"
                className="stellog-status"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : group.id)}
              >
                <span>{group.label}</span>
                <i className="stellog-status-track">
                  <b style={{ width: `${Math.max(share * 100, share > 0 ? 1.5 : 0)}%`, background: group.color }} />
                </i>
                <em>{total ? formatRate(share) : '—'}</em>
              </button>
              {expanded && (
                <div className="stellog-status-codes">
                  {codes.length === 0 && <p>No responses in this group.</p>}
                  {codes.map(status => (
                    <div key={status.statusCode} className="stellog-status stellog-status-code">
                      <span>{status.statusCode}</span>
                      <i className="stellog-status-track">
                        <b
                          style={{
                            width: `${Math.max(status.share * 100, status.share > 0 ? 1.5 : 0)}%`,
                            background: group.color,
                          }}
                        />
                      </i>
                      <em>{formatRate(status.share)}</em>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MetricsShimmer() {
  return (
    <div className="stellog-overview" aria-hidden="true">
      <div className="stellog-cards">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="stellog-shimmer stellog-stat-shimmer" />
        ))}
      </div>
      <div className="stellog-shimmer" style={{ height: 320 }} />
    </div>
  );
}

function errorShare(data: TenantMetrics) {
  if (!data.requests) return 0;
  const errors = data.statuses
    .filter(status => status.statusCode >= 400)
    .reduce((sum, status) => sum + status.requests, 0);
  return errors / data.requests;
}

function requestTrend(current: number, previous: number | undefined) {
  if (previous == null) return null;
  if (previous === 0) return current > 0 ? 'new' : null;
  return formatTrend((current - previous) / previous, current, previous);
}

function pointTrend(current: number, previous: number, suffix: string) {
  const delta = Math.round((current - previous) * 10) / 10;
  if (delta === 0) return null;
  return `${delta > 0 ? '+' : ''}${delta} ${suffix}`;
}

function latencyTrend(current: number | null, previous: number | null | undefined) {
  if (current == null || previous == null) return null;
  const delta = Math.round(current - previous);
  if (delta === 0) return null;
  return `${delta > 0 ? '+' : ''}${delta} ms`;
}

function routeParts(route: string) {
  const match = /^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)$/.exec(route);
  if (match) return { method: match[1] ?? 'GET', path: match[2] ?? route };
  return { method: 'GET', path: route };
}
