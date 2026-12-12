'use client';

import {
  Button,
  Column,
  Dialog,
  DialogTrigger,
  Form,
  FormButtons,
  FormField,
  FormSubmitButton,
  Icon,
  Modal,
  Row,
  SearchField,
  Text,
  TextField,
} from '@umami/react-zen';
import { useEffect, useState } from 'react';
import { EmptyCard } from '@/components/common/EmptyPlaceholder';
import { Favicon } from '@/components/common/Favicon';
import { PageBody } from '@/components/common/PageBody';
import { PageHeader } from '@/components/common/PageHeader';
import {
  useApi,
  useLoginQuery,
  useMessages,
  useModified,
  useMyOverviewQuery,
  useNavigation,
  useUpdateQuery,
} from '@/components/hooks';
import { ChevronDown, ChevronUp, Plus } from '@/components/icons';
import { DateFilter } from '@/components/input/DateFilter';
import { ProjectFilterChips, ProjectListFilter } from '@/components/input/ProjectListFilter';
import { formatLatency, trendOf } from '@/components/metrics/Fleet';
import { ROLES } from '@/lib/constants';
import type { MySite } from '@/stellog/my-overview';
import { propertyLabel } from '@/stellog/operator-report';
import { isReadOnlyOperator } from '@/stellog/project-nav';
import {
  type FilterQuery,
  type ProjectSortKey,
  filterProjects,
  sortProjects,
  trendPercent,
} from '@/stellog/project-list-filters';

type TeamRow = {
  id: string;
  name: string;
};

type UserProject = {
  id: string;
  name: string;
  href: string;
  domain: string | null;
  sites: number;
  apis: number;
  pageviews: number;
  visitors: number;
  requests: number;
  errors: number;
  errorRate: number;
  pageviewsPrevious: number;
  visitorsPrevious: number;
  requestsPrevious: number;
  pageviewsGrowth: number | null;
  requestsGrowth: number | null;
  p95: number | null;
  p95Capped: boolean;
};

const SORTS: { key: ProjectSortKey; label: string; align: 'left' | 'right' }[] = [
  { key: 'name', label: 'Project', align: 'left' },
  { key: 'pageviews', label: 'Pageviews', align: 'right' },
  { key: 'requests', label: 'API requests', align: 'right' },
  { key: 'errorRate', label: 'Error rate', align: 'right' },
  { key: 'p95', label: 'p95', align: 'right' },
  { key: 'trend', label: 'Trend', align: 'right' },
];

export function ProjectsPage() {
  const { user } = useLoginQuery();
  const { get, useQuery } = useApi();
  const { modified } = useModified('teams');
  const { router, query, updateParams } = useNavigation();
  const overview = useMyOverviewQuery();
  const canAdd = !!user && user.role !== ROLES.viewOnly && !isReadOnlyOperator(user);
  const [searchDraft, setSearchDraft] = useState(query.q || '');
  const teamsQuery = useQuery({
    queryKey: ['my-projects', user?.id, modified],
    queryFn: () =>
      get(`/users/${user.id}/teams`, { page: 1, pageSize: 100 }) as Promise<{ data: TeamRow[] }>,
    enabled: !!user?.id,
  });
  const search = `${query.q || ''}`.trim().slice(0, 100);
  const sort = isSort(query.sort) ? query.sort : 'requests';
  const order = query.order === 'asc' ? 'asc' : 'desc';
  const filters = filterQuery(query);
  const settled = !teamsQuery.isLoading && !overview.isLoading;
  const projects = projectRows(teamsQuery.data?.data ?? [], overview.data?.sites ?? []);
  const filtered = sortProjects(filterProjects(projects, filters, search), sort, order);
  const failed = settled && projects.length === 0 && Boolean(teamsQuery.error || overview.error);

  useEffect(() => {
    setSearchDraft(query.q || '');
  }, [query.q]);

  const push = (params: Record<string, string | number | undefined>) => {
    router.push(updateParams(params as Record<string, string>));
  };

  const clearFilters = () => {
    setSearchDraft('');
    push({
      q: undefined,
      page: undefined,
      fsrc: undefined,
      ferr: undefined,
      fp95: undefined,
      ftrend: undefined,
      fpv: undefined,
      freq: undefined,
    });
  };

  const toggleSort = (key: ProjectSortKey) => {
    const nextOrder =
      sort === key && order === 'desc' ? 'asc' : sort === key && order === 'asc' ? 'desc' : key === 'name' ? 'asc' : 'desc';
    push({ sort: key, order: nextOrder, page: undefined });
  };

  return (
    <PageBody>
      <Column gap="2" className="stellog-projects-page">
        <PageHeader title="Projects" description="Your projects, with their traffic and API health." showBorder={false} compact>
          {canAdd && <CreateProjectButton />}
        </PageHeader>
        <div className="stellog-projects-toolbar">
          <div className="stellog-projects-search">
            <SearchField
              value={searchDraft}
              placeholder="Search projects"
              style={{ width: '100%' }}
              onChange={setSearchDraft}
              onSearch={value => {
                setSearchDraft(value);
                push({ q: value.trim() || undefined, page: undefined });
              }}
            />
          </div>
          <div className="stellog-projects-actions">
            <ProjectListFilter query={filters} onApply={params => push({ ...params, page: undefined })} />
            <DateFilter value={overview.value} onChange={overview.setValue} showAllTime={false} />
          </div>
        </div>
        <ProjectFilterChips
          query={filters}
          onApply={params => push({ ...params, page: undefined })}
          onClear={clearFilters}
        />
        <section className="stellog-card stellog-projects-card">
          {!settled && projects.length === 0 && (
            <div className="stellog-shimmer-list" aria-hidden="true">
              <div className="stellog-shimmer stellog-shimmer-head" />
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="stellog-shimmer" />
              ))}
            </div>
          )}
          {failed && <Text>Projects could not be loaded.</Text>}
          {settled && projects.length === 0 && !failed && (
            <EmptyCard title="No projects" description="Create a project, then add a website or an API.">
              {canAdd && <CreateProjectButton />}
            </EmptyCard>
          )}
          {projects.length > 0 && filtered.length === 0 && (
            <EmptyCard title="No projects match these filters">
              <Button onPress={clearFilters}>Clear filters</Button>
            </EmptyCard>
          )}
          {filtered.length > 0 && (
            <div className="stellog-projects-table">
              <table className="stellog-table">
                <thead>
                  <tr>
                    {SORTS.map(column => (
                      <th key={column.key} style={{ textAlign: column.align }}>
                        <button
                          type="button"
                          className="stellog-sort"
                          aria-sort={sort === column.key ? (order === 'asc' ? 'ascending' : 'descending') : 'none'}
                          onClick={() => toggleSort(column.key)}
                        >
                          {column.label}
                          {sort === column.key && (order === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(row => {
                    const detail = propertyLabel(row.sites, row.apis);
                    const percent = trendPercent(row);
                    return (
                      <tr key={row.id} className="stellog-project-row" onClick={() => router.push(row.href)}>
                        <td>
                          <div className="stellog-project-cell">
                            <ProjectMark name={row.name} domain={row.domain} />
                            <div className="stellog-project-copy">
                              <div className="stellog-project-name">{row.name}</div>
                              {detail !== '1 site, 1 API' && <span className="stellog-project-meta">{detail}</span>}
                            </div>
                          </div>
                        </td>
                        <td className="stellog-num">{row.pageviews.toLocaleString()}</td>
                        <td className="stellog-num">{row.apis === 0 ? 'Not connected' : row.requests.toLocaleString()}</td>
                        <td className="stellog-num">{formatError(row.errorRate, row.requests)}</td>
                        <td className="stellog-num">{formatLatency(row.p95, row.p95Capped)}</td>
                        <td>
                          <span className="stellog-trend">
                            <TrendSpark values={sparkFor(row)} />
                            <span className={trendTone(percent)}>{trendOf(row)}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {projects.length > 0 && (
            <div className="stellog-projects-foot">
              <span>
                Showing {filtered.length} of {projects.length} projects
              </span>
              <span>Click a header to sort</span>
            </div>
          )}
        </section>
      </Column>
    </PageBody>
  );
}

export function CreateProjectButton() {
  const { mutateAsync, error, isPending, touch } = useUpdateQuery('/teams');
  const { getErrorMessage } = useMessages();
  const { router } = useNavigation();

  return (
    <DialogTrigger>
      <Button variant="primary">
        <Icon>
          <Plus />
        </Icon>
        <Text>Create project</Text>
      </Button>
      <Modal>
        <Dialog title="Create project" style={{ width: 400 }}>
          {({ close }) => (
            <Form
              error={getErrorMessage(error)}
              onSubmit={async (data: { name: string }) => {
                const created = (await mutateAsync({ name: data.name })) as { id?: string };
                if (!created?.id) {
                  throw new Error('The project was created without an id.');
                }
                touch('teams');
                close();
                router.push(`/projects/${created.id}`);
              }}
            >
              <FormField name="name" label="Name">
                <TextField autoComplete="off" />
              </FormField>
              <Text color="muted">You can add a website or an API on the next screen.</Text>
              <FormButtons>
                <Button onPress={close} isDisabled={isPending}>
                  Cancel
                </Button>
                <FormSubmitButton variant="primary" isDisabled={isPending}>
                  Create
                </FormSubmitButton>
              </FormButtons>
            </Form>
          )}
        </Dialog>
      </Modal>
    </DialogTrigger>
  );
}

function projectRows(teams: TeamRow[], sites: MySite[]): UserProject[] {
  const byTeam = new Map<string, MySite[]>();
  for (const site of sites) {
    if (!site.teamId) continue;
    const owned = byTeam.get(site.teamId) ?? [];
    owned.push(site);
    byTeam.set(site.teamId, owned);
  }

  const seen = new Set<string>();
  const rows: UserProject[] = teams.map(team => {
    seen.add(team.id);
    return fromSites(team.id, team.name, `/projects/${team.id}`, byTeam.get(team.id) ?? []);
  });

  for (const [teamId, owned] of byTeam) {
    if (seen.has(teamId)) continue;
    rows.push(fromSites(teamId, owned.find(site => site.teamName)?.teamName || 'Project', `/projects/${teamId}`, owned));
  }

  for (const site of sites.filter(item => !item.teamId)) {
    rows.push(
      fromSites(
        site.websiteId,
        site.name,
        site.kind === 'api' ? `/websites/${site.websiteId}/api` : `/websites/${site.websiteId}`,
        [site],
      ),
    );
  }

  return rows;
}

function fromSites(id: string, name: string, href: string, owned: MySite[]): UserProject {
  const sites = owned.filter(site => site.kind !== 'api').length;
  const apis = owned.filter(site => site.kind === 'api').length;
  const pageviews = sum(owned, site => site.pageviews);
  const pageviewsPrevious = sum(owned, site => site.pageviewsPrevious);
  const visitors = sum(owned, site => site.visitors);
  const visitorsPrevious = sum(owned, site => site.visitorsPrevious);
  const requests = sum(owned, site => site.requests);
  const requestsPrevious = sum(owned, site => site.requestsPrevious);
  const errors = sum(owned, site => site.errors);
  const website = owned.find(site => site.kind !== 'api' && site.domain);
  const api = [...owned]
    .filter(site => site.kind === 'api')
    .sort((left, right) => right.requests - left.requests)
    .find(site => site.p95 != null);

  return {
    id,
    name,
    href,
    domain: website?.domain ?? owned.find(site => site.domain)?.domain ?? null,
    sites,
    apis,
    pageviews,
    visitors,
    requests,
    errors,
    errorRate: requests === 0 ? 0 : errors / requests,
    pageviewsPrevious,
    visitorsPrevious,
    requestsPrevious,
    pageviewsGrowth: growth(pageviews, pageviewsPrevious),
    requestsGrowth: growth(requests, requestsPrevious),
    p95: api?.p95 ?? null,
    p95Capped: api?.p95Capped ?? false,
  };
}

function sum(sites: MySite[], pick: (site: MySite) => number) {
  return sites.reduce((total, site) => total + pick(site), 0);
}

function growth(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? null : 0;
  return (current - previous) / previous;
}

function sparkFor(row: UserProject): number[] {
  const api = row.requests > 0 || row.requestsPrevious > 0;
  const previous = api ? row.requestsPrevious : row.pageviewsPrevious;
  const current = api ? row.requests : row.pageviews;
  if (previous === 0 && current === 0) return [];
  return [previous, previous, current];
}

function TrendSpark({ values }: { values: number[] }) {
  const series = values.length >= 2 ? values.slice(-14) : [0, 0];
  const width = 72;
  const height = 18;
  const pad = 2;
  const max = Math.max(...series);
  const min = Math.min(...series);
  const range = max - min || 1;
  const points = series
    .map((value, index) => {
      const x = pad + (index / (series.length - 1)) * (width - pad * 2);
      const y = pad + (1 - (value - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg className="stellog-spark" width="72" height="18" viewBox="0 0 72 18" aria-hidden="true">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

function trendTone(percent: number | null) {
  if (percent != null && percent >= 3) return 'stellog-trend-up';
  if (percent != null && percent <= -3) return 'stellog-trend-down';
  return 'stellog-trend-flat';
}

function formatError(rate: number, requests: number) {
  if (requests <= 0) return '—';
  return `${(rate * 100).toFixed(1)}%`;
}

function filterQuery(query: Record<string, string>): FilterQuery {
  return {
    fsrc: query.fsrc,
    ferr: query.ferr,
    fp95: query.fp95,
    ftrend: query.ftrend,
    fpv: query.fpv,
    freq: query.freq,
  };
}

function isSort(value: string | undefined): value is ProjectSortKey {
  return (
    value === 'name' ||
    value === 'pageviews' ||
    value === 'visitors' ||
    value === 'requests' ||
    value === 'errorRate' ||
    value === 'p95' ||
    value === 'trend'
  );
}

function ProjectMark({ name, domain }: { name: string; domain: string | null }) {
  const letter = name.trim().charAt(0).toUpperCase() || '?';
  const [failed, setFailed] = useState(false);
  return (
    <span className="stellog-project-mark stellog-project-mark-table" aria-hidden="true">
      {domain && !failed ? (
        <Favicon domain={domain} onError={() => setFailed(true)} />
      ) : (
        <span className="stellog-project-initial">{letter}</span>
      )}
    </span>
  );
}
