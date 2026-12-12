'use client';

import { Column } from '@umami/react-zen';
import { useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { LedgerReports } from '@/app/(main)/websites/[websiteId]/ledger/LedgerPage';
import { EmptyCard } from '@/components/common/EmptyPlaceholder';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Favicon } from '@/components/common/Favicon';
import Link from '@/components/common/Link';
import { PageBody } from '@/components/common/PageBody';
import { Panel } from '@/components/common/Panel';
import { useApi, useDateParameters, useDateRange, useLoginQuery, useNavigation } from '@/components/hooks';
import { formatLatency, formatRate, formatTrend } from '@/components/metrics/Fleet';
import { ProjectAudience } from '@/components/metrics/ProjectAudience';
import { TrafficChart } from '@/components/metrics/TrafficChart';
import { ROLES } from '@/lib/constants';
import { formatLongNumber } from '@/lib/format';
import { displayedTrend } from '@/stellog/demo-series';
import type { LedgerRow } from '@/stellog/ledger';
import type { OperatorProject } from '@/stellog/operator-report';
import type { ProjectBreakdown } from '@/stellog/project-view';
import { isReadOnlyOperator } from '@/stellog/project-nav';
import { WebsiteAddButton } from '../../websites/WebsiteAddButton';
import { useProjectView } from './useProjectView';

export function ProjectOverview({ projectId }: { projectId: string }) {
  const { user } = useLoginQuery();
  const canAdd = !!user && user.role !== ROLES.viewOnly && !isReadOnlyOperator(user);
  const projectQuery = useProjectView(projectId);
  const view = projectQuery.data;
  const project = view?.project;
  const site = view?.sites[0];
  const api = view?.apis[0];

  return (
    <PageBody>
      <Column margin="2" gap="4">
        {projectQuery.isLoading && (
          <LoadingPanel isLoading minHeight="360px">
            <span />
          </LoadingPanel>
        )}
        {projectQuery.error && <p className="stellog-overview-note">This project could not be loaded.</p>}
        {project && (
          <header className="stellog-project-head">
            <ProjectMark name={project.name} domain={project.domain} />
            <div>
              <h1>{project.name}</h1>
              <p>{propertyLine(project.sites, project.apis)}</p>
            </div>
          </header>
        )}
        {project && (
          <OverviewLayout
            projectId={projectId}
            project={project}
            series={view?.series ?? []}
            audience={view?.audience}
            siteId={site?.id}
            apiId={api?.id}
            canAdd={canAdd}
            empty={!site && !api}
          />
        )}
      </Column>
    </PageBody>
  );
}

function OverviewLayout({
  projectId,
  project,
  series,
  audience,
  siteId,
  apiId,
  canAdd,
  empty,
}: {
  projectId: string;
  project: OperatorProject;
  series: Array<{ t: string; site: number; visitors: number; api: number }>;
  audience?: ProjectBreakdown;
  siteId?: string;
  apiId?: string;
  canAdd: boolean;
  empty: boolean;
}) {
  const { dateRange } = useDateRange();
  const websiteId = siteId ?? apiId;
  const hourly = dateRange.endDate.getTime() - dateRange.startDate.getTime() <= 2 * 86400000;

  return (
    <div className="stellog-overview">
      <WebsiteControls websiteId={websiteId} allowDownload={false} />

      {empty ? (
        <Panel>
          <EmptyCard title="No properties" description="Add a website or an API.">
            {canAdd && (
              <div className="stellog-overview-add">
                <WebsiteAddButton teamId={projectId} kind="site" />
                <WebsiteAddButton teamId={projectId} kind="api" />
              </div>
            )}
          </EmptyCard>
        </Panel>
      ) : (
        <>
          <MetricRow project={project} siteId={siteId} />
          <TrafficChart
            points={series}
            start={dateRange.startDate}
            end={dateRange.endDate}
            unit={hourly ? 'hour' : 'day'}
            metrics={['api', 'pageviews', 'visitors']}
          />
          {siteId && <RecentActivity projectId={projectId} siteId={siteId} />}
          {audience && <ProjectAudience audience={audience} />}
        </>
      )}
    </div>
  );
}

function MetricRow({ project, siteId }: { project: OperatorProject; siteId?: string }) {
  const { dateRange } = useDateRange();
  const length = dateRange.endDate.getTime() - dateRange.startDate.getTime();
  const ledger = useLedger(siteId);
  const previous = useLedger(siteId, {
    startAt: dateRange.startDate.getTime() - length,
    endAt: dateRange.startDate.getTime(),
  });
  const walletCount = countName(ledger.data, 'wallet_created');
  const walletPrevious = countName(previous.data, 'wallet_created');
  const site = project.sites > 0;
  const api = project.apis > 0;

  return (
    <div className="stellog-cards">
      <StatCard
        label="Visitors"
        empty={!site}
        value={formatLongNumber(project.visitors)}
        trend={trendText(project.visitorsGrowth, project.visitors, project.visitorsPrevious)}
      />
      <StatCard
        label="Pageviews"
        empty={!site}
        value={formatLongNumber(project.pageviews)}
        trend={trendText(project.pageviewsGrowth, project.pageviews, project.pageviewsPrevious)}
      />
      <StatCard
        label="API requests"
        empty={!api}
        value={formatLongNumber(project.requests)}
        trend={trendText(project.requestsGrowth, project.requests, project.requestsPrevious)}
        detail={apiDetail(project)}
      />
      <StatCard
        label="Wallets"
        empty={!siteId}
        loading={!!siteId && ledger.isLoading}
        value={walletCount.toLocaleString()}
        trend={
          previous.data
            ? trendText(walletGrowth(walletCount, walletPrevious), walletCount, walletPrevious)
            : null
        }
      />
    </div>
  );
}

function RecentActivity({ projectId, siteId }: { projectId: string; siteId: string }) {
  const { query } = useNavigation();

  return (
    <LedgerReports
      websiteId={siteId}
      summary="none"
      limit={5}
      columns="activity"
      header={
        <div className="stellog-overview-card-head">
          <h2>Recent activity</h2>
          <Link className="stellog-overview-link" href={ledgerHref(projectId, query.date)}>
            View all
          </Link>
        </div>
      }
    />
  );
}

function StatCard({
  label,
  value,
  trend,
  detail,
  empty,
  loading,
}: {
  label: string;
  value?: string;
  trend?: string | null;
  detail?: string;
  empty?: boolean;
  loading?: boolean;
}) {
  return (
    <article className="stellog-card stellog-metric">
      <span>{label}</span>
      {empty ? (
        <strong className="stellog-stat-empty">Not connected</strong>
      ) : loading ? (
        <strong>—</strong>
      ) : (
        <>
          <p>
            <strong>{value}</strong>
            {trend && trend !== '—' && trend !== 'new' ? <em>{trend}</em> : null}
          </p>
          {detail ? <small>{detail}</small> : null}
        </>
      )}
    </article>
  );
}

function useLedger(websiteId?: string, range?: { startAt: number; endAt: number }) {
  const { get, useQuery } = useApi();
  const params = useDateParameters();
  const startAt = range?.startAt ?? params.startAt;
  const endAt = range?.endAt ?? params.endAt;

  return useQuery({
    queryKey: ['overview-ledger', websiteId, startAt, endAt],
    queryFn: () =>
      get(websiteId ? `/websites/${websiteId}/ledger` : '/me/ledger', {
        startAt,
        endAt,
      }) as Promise<LedgerRow[]>,
    enabled: !!websiteId,
  });
}

function countName(rows: LedgerRow[] | undefined, name: string) {
  return (rows ?? []).filter(row => row.name === name).length;
}

function walletGrowth(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / previous;
}

function trendText(growth: number | null, current: number, previous: number) {
  const text = formatTrend(growth, current, previous);
  const shown = displayedTrend(growth);
  if (shown == null || text === 'new' || text === '—') return text;
  return text;
}

function apiDetail(project: OperatorProject) {
  const errors = project.requests ? formatRate(project.errorRate) : '0%';
  return `${errors} errors · p95 ${formatLatency(project.p95, project.p95Capped)}`;
}

function ProjectMark({ name, domain }: { name: string; domain: string | null }) {
  const letter = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <span className="stellog-project-letter">
      {domain ? <LogoOrLetter domain={domain} letter={letter} /> : letter}
    </span>
  );
}

function LogoOrLetter({ domain, letter }: { domain: string; letter: string }) {
  const [logo, setLogo] = useState(false);
  return (
    <>
      <Favicon
        domain={domain}
        width={32}
        height={32}
        onLoad={event => {
          const image = event.currentTarget;
          const wide = image.naturalWidth > image.naturalHeight * 1.35;
          if (image.naturalWidth >= 24 && image.naturalHeight >= 24 && !wide) setLogo(true);
        }}
        onError={() => setLogo(false)}
        style={{ display: logo ? 'block' : 'none' }}
      />
      {logo ? null : letter}
    </>
  );
}

function propertyLine(sites: number, apis: number) {
  const site = sites === 1 ? '1 site' : `${sites} sites`;
  const api = apis === 1 ? '1 API' : `${apis} APIs`;
  if (sites > 0 && apis > 0) return `${site} · ${api}`;
  if (sites > 0) return site;
  if (apis > 0) return api;
  return 'No properties';
}

function ledgerHref(projectId: string, date: unknown) {
  if (!date) return `/projects/${projectId}/ledger`;
  return `/projects/${projectId}/ledger?date=${encodeURIComponent(String(date))}`;
}
