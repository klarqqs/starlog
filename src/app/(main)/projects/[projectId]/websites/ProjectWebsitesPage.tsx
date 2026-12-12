'use client';

import { Column, Text } from '@umami/react-zen';
import { EmptyCard } from '@/components/common/EmptyPlaceholder';
import { PageBody } from '@/components/common/PageBody';
import { Panel } from '@/components/common/Panel';
import { useLoginQuery } from '@/components/hooks';
import { useWebsiteStatsQuery } from '@/components/hooks/queries/useWebsiteStatsQuery';
import { WeeklyTraffic } from '@/components/metrics/WeeklyTraffic';
import { WorldMap } from '@/components/metrics/WorldMap';
import { ROLES } from '@/lib/constants';
import { formatLongNumber, formatShortTime } from '@/lib/format';
import { isReadOnlyOperator } from '@/stellog/project-nav';
import { WebsiteAddButton } from '../../../websites/WebsiteAddButton';
import { WebsitesDataTable } from '../../../websites/WebsitesDataTable';
import { useProjectView } from '../useProjectView';

export function ProjectWebsitesPage({ projectId }: { projectId: string }) {
  const { user } = useLoginQuery();
  const projectQuery = useProjectView(projectId);
  const canAdd = !!user && user.role !== ROLES.viewOnly && !isReadOnlyOperator(user);
  const ids = projectQuery.data?.sites.map(site => site.id);

  return (
    <PageBody>
      <Column margin="2" gap="6" className="stellog-website">
        <header className="stellog-events-head">
          <div>
            <h1>Websites</h1>
            <p>Pageviews and visitors for this project.</p>
          </div>
          {canAdd && <WebsiteAddButton teamId={projectId} kind="site" />}
        </header>
        {projectQuery.isLoading && <Text>Loading websites.</Text>}
        {projectQuery.error && <Text>This project could not be loaded.</Text>}
        {projectQuery.data?.sites.map(site => (
          <SiteVisitStats key={site.id} websiteId={site.id} name={site.name} domain={site.domain} />
        ))}
        {projectQuery.data?.sites[0] && (
          <div className="stellog-audience">
            <section className="stellog-card stellog-map-card">
              <h2>Visitors by country</h2>
              <WorldMap websiteId={projectQuery.data.sites[0].id} fill />
            </section>
            <section className="stellog-card">
              <h2>Traffic by hour</h2>
              <WeeklyTraffic websiteId={projectQuery.data.sites[0].id} />
            </section>
          </div>
        )}
        {ids && (
          <Panel>
            <WebsitesDataTable
              teamId={projectId}
              includeIds={ids}
              kind="site"
              showActions={canAdd}
              renderEmpty={() => (
                <EmptyCard title="No website yet" description="Add a website to this project." />
              )}
            />
          </Panel>
        )}
      </Column>
    </PageBody>
  );
}

function SiteVisitStats({
  websiteId,
  name,
  domain,
}: {
  websiteId: string;
  name: string;
  domain: string | null;
}) {
  const { data, isLoading } = useWebsiteStatsQuery({ websiteId });
  if (isLoading) {
    return (
      <div className="stellog-overview-metrics" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="stellog-shimmer stellog-visit-shimmer" />
        ))}
      </div>
    );
  }
  if (!data) return null;
  const visits = data.visits || 0;
  const bounce = visits ? `${Math.round((Math.min(visits, data.bounces) / visits) * 100)}%` : '—';
  const duration = visits ? formatShortTime(Math.abs(~~(data.totaltime / visits)), ['m', 's'], ' ') : '—';

  return (
    <div className="stellog-visit-stats">
      <h2>{name}</h2>
      {domain && <p className="stellog-overview-note">{domain}</p>}
      <div className="stellog-overview-metrics">
        <VisitStat label="Visits" value={formatLongNumber(data.visits)} />
        <VisitStat label="Views" value={formatLongNumber(data.pageviews)} />
        <VisitStat label="Bounce rate" value={bounce} />
        <VisitStat label="Visit duration" value={duration} />
      </div>
    </div>
  );
}

function VisitStat({ label, value }: { label: string; value: string }) {
  return (
    <section className="stellog-overview-card stellog-stat">
      <div className="stellog-stat-label">{label}</div>
      <div className="stellog-stat-value">{value}</div>
    </section>
  );
}
