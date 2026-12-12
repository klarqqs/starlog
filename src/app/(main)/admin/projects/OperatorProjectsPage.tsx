'use client';

import { Button, Column, Dialog, DialogTrigger, Icon, Modal, Row, SearchField, Text } from '@umami/react-zen';
import { useEffect, useState } from 'react';
import { EmptyCard } from '@/components/common/EmptyPlaceholder';
import { ProjectMark } from '@/components/common/ProjectMark';
import { PageHeader } from '@/components/common/PageHeader';
import { useApi, useLoginQuery, useNavigation } from '@/components/hooks';
import { ChevronDown, ChevronUp, Ellipsis } from '@/components/icons';
import { AiSummaryButton } from '@/components/input/AiSummaryButton';
import { DateFilter } from '@/components/input/DateFilter';
import { ProjectFilterChips, ProjectListFilter } from '@/components/input/ProjectListFilter';
import { formatLatency, trendOf } from '@/components/metrics/Fleet';
import { rememberDateRange, resolveDateRange } from '@/lib/dashboard-date';
import { parseDateRange } from '@/lib/date';
import { parseProjectId, propertyLabel } from '@/stellog/operator-report';
import {
  type FilterQuery,
  type ProjectSortKey,
  filterProjects,
  sortProjects,
  trendPercent,
} from '@/stellog/project-list-filters';

type Project = {
  id: string;
  type: 'team' | 'website';
  name: string;
  status: 'active' | 'pending';
  properties: number;
  pendingProperties: number;
  sites: number;
  apis: number;
  websiteIds: string[];
  domain: string | null;
  pageviews: number;
  visitors: number;
  requests: number;
  errors: number;
  errorRate: number;
  pageviewsGrowth: number | null;
  visitorsGrowth: number | null;
  requestsGrowth: number | null;
  pageviewsPrevious: number;
  visitorsPrevious: number;
  requestsPrevious: number;
  p50: number | null;
  p95: number | null;
  p50Capped: boolean;
  p95Capped: boolean;
  spark?: number[];
};

const SORTS: { key: ProjectSortKey; label: string; align: 'left' | 'right' }[] = [
  { key: 'name', label: 'Project', align: 'left' },
  { key: 'pageviews', label: 'Pageviews', align: 'right' },
  { key: 'requests', label: 'API requests', align: 'right' },
  { key: 'errorRate', label: 'Error rate', align: 'right' },
  { key: 'p95', label: 'p95', align: 'right' },
  { key: 'trend', label: 'Trend', align: 'right' },
];

export function OperatorProjectsPage() {
  const { get, post, del, useQuery } = useApi();
  const { user } = useLoginQuery();
  const canManage = !!user?.isAdmin;
  const { router, query, updateParams } = useNavigation();
  const [searchDraft, setSearchDraft] = useState(query.q || '');
  const dateValue = resolveDateRange(query.date);
  const parsed = parseDateRange(dateValue) ?? parseDateRange('30day');
  const startAt = parsed?.startDate.getTime() ?? Date.now() - 30 * 24 * 60 * 60 * 1000;
  const endAt = parsed?.endDate.getTime() ?? Date.now();
  const units: readonly string[] = ['minute', 'hour', 'day', 'week', 'month', 'year'];
  const unit = parsed?.unit && units.includes(parsed.unit) ? parsed.unit : 'day';
  const search = `${query.q || ''}`.trim().slice(0, 100);
  const sort = isSort(query.sort) ? query.sort : 'requests';
  const order = query.order === 'asc' ? 'asc' : 'desc';
  const filters = filterQuery(query);

  useEffect(() => {
    setSearchDraft(query.q || '');
  }, [query.q]);

  const projectsQuery = useQuery({
    queryKey: ['operator-projects', startAt, endAt, unit],
    refetchInterval: 60_000,
    queryFn: () =>
      get('/admin/projects', {
        startAt,
        endAt,
        unit,
        status: 'all',
      }) as Promise<{ enrollmentMode: 'open' | 'approval-required'; projects: Project[] }>,
  });

  const projects = (projectsQuery.data?.projects ?? []).map(project => ({
    ...project,
    sites: project.sites ?? 0,
    apis: project.apis ?? 0,
    websiteIds: project.websiteIds ?? [],
  }));
  const filtered = sortProjects(filterProjects(projects, filters, search), sort, order);

  const push = (params: Record<string, string | number | undefined>) => {
    if (typeof params.date === 'string') rememberDateRange(params.date);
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
    const nextOrder = sort === key && order === 'desc' ? 'asc' : sort === key && order === 'asc' ? 'desc' : key === 'name' ? 'asc' : 'desc';
    push({ sort: key, order: nextOrder, page: undefined });
  };

  return (
    <Column gap="2" className="stellog-projects-page">
      <PageHeader title="Projects" description="Every project, with its traffic and API health." showBorder={false} compact>
        <AiSummaryButton scope="projects" />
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
          <DateFilter value={dateValue} onChange={value => push({ date: value })} showAllTime={false} />
        </div>
      </div>
      <ProjectFilterChips
        query={filters}
        onApply={params => push({ ...params, page: undefined })}
        onClear={clearFilters}
      />
      <section className="stellog-card stellog-projects-card">
        {projectsQuery.isLoading && (
          <div className="stellog-shimmer-list" aria-hidden="true">
            <div className="stellog-shimmer stellog-shimmer-head" />
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="stellog-shimmer" />
            ))}
          </div>
        )}
        {projectsQuery.error && <Text>Projects could not be loaded.</Text>}
        {projectsQuery.data && projects.length === 0 && (
          <EmptyCard title="No projects" description="No projects match this range." />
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
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {filtered.map(row => {
                  const path = projectPath(row);
                  const detail = propertyLabel(row.sites, row.apis);
                  const percent = trendPercent(row);
                  return (
                    <tr
                      key={row.id}
                      className={path ? 'stellog-project-row' : undefined}
                      onClick={() => path && router.push(path)}
                    >
                      <td>
                        <div className="stellog-project-cell">
                          <ProjectMark name={row.name} domain={row.domain} />
                          <div className="stellog-project-copy">
                            <div className="stellog-project-name">
                              {row.name}
                              {row.name === 'Obba' && (
                                <span className="stellog-live">
                                  <i />
                                  Live
                                </span>
                              )}
                            </div>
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
                          <TrendSpark values={row.spark ?? []} />
                          <span className={trendTone(percent)}>{trendOf(row)}</span>
                        </span>
                      </td>
                      {canManage && (
                        <td onClick={event => event.stopPropagation()}>
                          <DialogTrigger>
                            <Button variant="quiet" aria-label={`Actions for ${row.name}`}>
                              <Icon>
                                <Ellipsis />
                              </Icon>
                            </Button>
                            <Modal>
                              <Dialog title={row.name} style={{ width: 400 }}>
                                {({ close }) => (
                                  <Column gap="4">
                                    <Text>
                                      {row.status === 'pending'
                                        ? 'Approve this project, or remove it from the ranking.'
                                        : 'Remove this project from the ranking.'}
                                    </Text>
                                    <Row justifyContent="flex-end" gap="2">
                                      <Button onPress={close}>Cancel</Button>
                                      {row.status === 'pending' && (
                                        <Button
                                          variant="primary"
                                          onPress={() => {
                                            close();
                                            act(post, row, 'approve', () => projectsQuery.refetch());
                                          }}
                                        >
                                          Approve
                                        </Button>
                                      )}
                                      <Button
                                        variant="danger"
                                        onPress={() => {
                                          close();
                                          act(del, row, '', () => projectsQuery.refetch());
                                        }}
                                      >
                                        Remove
                                      </Button>
                                    </Row>
                                  </Column>
                                )}
                              </Dialog>
                            </Modal>
                          </DialogTrigger>
                        </td>
                      )}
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
  );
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

async function act(
  method: (url: string) => Promise<unknown>,
  project: Project,
  action: 'approve' | '',
  reload: () => void,
) {
  const [, type, id] = project.id.match(/^(team|website):(.+)$/) || [];
  const suffix = action ? `/${action}` : '';
  await method(`/admin/projects/${type}/${id}${suffix}`);
  reload();
}

function projectPath(row: { id: string; websiteIds: string[] }) {
  const parsed = parseProjectId(row.id);
  if (parsed?.type === 'team') return `/projects/${parsed.id}`;
  if (row.websiteIds[0]) return `/websites/${row.websiteIds[0]}`;
  return '';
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

