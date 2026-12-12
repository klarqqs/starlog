'use client';

import { Column, Row } from '@umami/react-zen';
import { ApiMetricsPage } from '@/app/(main)/websites/[websiteId]/api/ApiMetricsPage';
import { EmptyCard } from '@/components/common/EmptyPlaceholder';
import { PageBody } from '@/components/common/PageBody';
import { Panel } from '@/components/common/Panel';
import { useLoginQuery } from '@/components/hooks';
import { WebsiteDateFilter } from '@/components/input/WebsiteDateFilter';
import { WebsiteFilterButton } from '@/components/input/WebsiteFilterButton';
import { FilterBar } from '@/components/input/FilterBar';
import { ROLES } from '@/lib/constants';
import { isReadOnlyOperator } from '@/stellog/project-nav';
import { WebsiteAddButton } from '../../../websites/WebsiteAddButton';
import { useProjectView } from '../useProjectView';

export function ProjectApisPage({ projectId }: { projectId: string }) {
  const { user } = useLoginQuery();
  const projectQuery = useProjectView(projectId);
  const canAdd = !!user && user.role !== ROLES.viewOnly && !isReadOnlyOperator(user);
  const apis = projectQuery.data?.apis ?? [];
  const api = apis[0];

  return (
    <PageBody>
      <Column margin="2" gap="6">
        <header className="stellog-api-head">
          <div>
            <h1>APIs</h1>
            {api ? (
              <p className="stellog-api-host">
                <i />
                {api.domain || api.name} · Mainnet
              </p>
            ) : (
              <p className="stellog-api-host">Requests, errors, and latency for this project.</p>
            )}
          </div>
          <Row alignItems="center" justifyContent="flex-end" gap="3" wrap="wrap">
            {api && <WebsiteFilterButton websiteId={api.id} />}
            <WebsiteDateFilter websiteId={api?.id} showButtons={false} allowCompare={false} />
            {canAdd && apis.length === 0 && <WebsiteAddButton teamId={projectId} kind="api" />}
          </Row>
        </header>
        {api && <FilterBar websiteId={api.id} />}
        {projectQuery.isLoading && <p className="stellog-overview-note">Loading APIs.</p>}
        {projectQuery.error && <p className="stellog-overview-note">This project could not be loaded.</p>}
        {projectQuery.data && apis.length === 0 && (
          <Panel>
            <EmptyCard title="No API yet" description="Add an API to this project." />
          </Panel>
        )}
        {apis.map(item => (
          <section key={item.id} className="stellog-card">
            <h2>{item.name}</h2>
            <p className="stellog-overview-note">{item.domain || "No domain"}</p>
            <ApiMetricsPage websiteId={item.id} />
          </section>
        ))}
      </Column>
    </PageBody>
  );
}
