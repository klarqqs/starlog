'use client';

import { Button, Column, Grid, Label, ListItem, Row, Select, TextField } from '@umami/react-zen';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Chart } from '@/components/charts/Chart';
import Link from '@/components/common/Link';
import { PageBody } from '@/components/common/PageBody';
import {
  useApi,
  useConfig,
  useLocale,
  useLoginQuery,
  useMessages,
  useMobile,
  useNavigation,
  useProjectDateRange,
  useTimezone,
} from '@/components/hooks';
import { ListFilter } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { DateFilter } from '@/components/input/DateFilter';
import { FilterChip } from '@/components/input/FilterChip';
import styles from '@/components/input/WebsiteFilterButton.module.css';
import { renderDateLabels } from '@/lib/charts';
import { generateTimeSeries } from '@/lib/date';
import { formatLongNumber } from '@/lib/format';
import { relativeTime } from '@/stellog/setup-copy';
import type { EventsBoard as EventsPayload, LedgerName } from '@/stellog/events-board';

const TYPES: Array<{ id: LedgerName; label: string }> = [
  { id: 'tx_sent', label: 'Payments sent' },
  { id: 'tx_received', label: 'Payments received' },
  { id: 'trustline_added', label: 'Trustlines added' },
  { id: 'wallet_created', label: 'Wallets created' },
];

const CHARTS = [
  { id: 'all', label: 'All', title: 'Events per day' },
  { id: 'payments', label: 'Payments', title: 'Payments per day' },
  { id: 'trustlines', label: 'Trustlines', title: 'Trustlines added per day' },
  { id: 'wallets', label: 'Wallets', title: 'Wallets created per day' },
] as const;

type ChartId = (typeof CHARTS)[number]['id'];

const LINE = '#71aeff';

export function EventsBoard() {
  const { get, useQuery } = useApi();
  const { user } = useLoginQuery();
  const { demoMode } = useConfig();
  const { range, value, setValue } = useProjectDateRange();
  const { timezone } = useTimezone();
  const { query, router, updateParams } = useNavigation();
  const type = isType(query.etype) ? query.etype : '';
  const project = isUuid(query.eproject) ? query.eproject : '';
  const asset = query.easset === 'USDC' || query.easset === 'EURC' || query.easset === 'XLM' ? query.easset : '';
  const amountMin = numberParam(query.eamin);
  const amountMax = numberParam(query.eamax);
  const expanded = query.elist === '1';
  const startAt = range?.startDate.getTime();
  const endAt = range?.endDate.getTime();

  const board = useQuery({
    queryKey: ['events-board', startAt, endAt, timezone, type, project, asset, amountMin, amountMax, expanded],
    queryFn: () =>
      get('/me/events', {
        startAt,
        endAt,
        timezone,
        ...(type ? { type } : {}),
        ...(project ? { project } : {}),
        ...(asset ? { asset } : {}),
        ...(amountMin != null ? { amountMin } : {}),
        ...(amountMax != null ? { amountMax } : {}),
        limit: expanded ? 24 : 6,
      }) as Promise<EventsPayload>,
    enabled: startAt != null && endAt != null,
    refetchInterval: demoMode ? 10_000 : 60_000,
  });

  const operator = user?.role === 'operator' || user?.role === 'admin' || user?.isAdmin === true;
  const projectCount = board.data?.choices.projects.length ?? 0;
  const subtitle = operator
    ? 'Stellar activity across all projects'
    : projectCount === 1
      ? 'Stellar activity for your project'
      : 'Stellar activity for your projects';

  const push = (params: Record<string, string | number | undefined>) => {
    router.push(updateParams(params as Record<string, string>));
  };

  return (
    <PageBody>
      <Column margin="2" gap="4" className="stellog-events">
        <header className="stellog-events-head">
          <div>
            <h1>Events</h1>
            <p>{subtitle}</p>
          </div>
          <Row alignItems="center" justifyContent="flex-end" gap="3" wrap="wrap">
            <EventsFilter
              type={type}
              project={project}
              asset={asset}
              amountMin={amountMin}
              amountMax={amountMax}
              projects={board.data?.choices.projects ?? []}
              onApply={params => push(params)}
            />
            <DateFilter value={value} onChange={setValue} showAllTime={false} />
          </Row>
        </header>
        <EventChips
          type={type}
          project={project}
          asset={asset}
          amountMin={amountMin}
          amountMax={amountMax}
          projects={board.data?.choices.projects ?? []}
          onApply={params => push(params)}
          onClear={() =>
            push({ etype: undefined, eproject: undefined, easset: undefined, eamin: undefined, eamax: undefined })
          }
        />
        {board.isLoading && !board.data && <EventsSkeleton />}
        {board.error && <p className="stellog-setup-note">Events could not be loaded.</p>}
        {board.data && range && (
          <EventsBody
            data={board.data}
            start={range.startDate}
            end={range.endDate}
            expanded={expanded}
            demo={!!demoMode}
            onToggleList={() => push({ elist: expanded ? undefined : '1' })}
          />
        )}
      </Column>
    </PageBody>
  );
}

function EventsBody({
  data,
  start,
  end,
  expanded,
  demo,
  onToggleList,
}: {
  data: EventsPayload;
  start: Date;
  end: Date;
  expanded: boolean;
  demo: boolean;
  onToggleList: () => void;
}) {
  const rate = data.events ? data.succeeded / data.events : 0;
  const previousRate = data.previous.events ? data.previous.succeeded / data.previous.events : 0;
  const maxProject = Math.max(...data.projects.map(project => project.count), 1);
  const typeTotal = data.types.reduce((sum, row) => sum + row.count, 0);
  const ordered = TYPES.map(item => data.types.find(row => row.name === item.id)).filter(
    (row): row is { name: LedgerName; count: number } => !!row && row.count > 0,
  );

  return (
    <>
      <div className="stellog-cards">
        <Stat label="Events" value={formatLongNumber(data.events)} trend={percentTrend(data.events, data.previous.events)} />
        <Stat
          label="Payments"
          value={formatLongNumber(data.payments)}
          trend={percentTrend(data.payments, data.previous.payments)}
        />
        <Stat
          label="New wallets"
          value={formatLongNumber(data.wallets)}
          trend={percentTrend(data.wallets, data.previous.wallets)}
        />
        <Stat
          label="Success rate"
          value={data.events ? `${(rate * 100).toFixed(1)}%` : '—'}
          trend={data.events && data.previous.events ? pointsTrend(rate, previousRate) : null}
        />
      </div>
      <EventsChart data={data} start={start} end={end} />
      <div className="stellog-events-split">
        <section className="stellog-card">
          <header className="stellog-events-card-head">
            <h2>Event types</h2>
            <span>Events</span>
          </header>
          <div className="stellog-share-list">
            {ordered.map(row => {
              const percent = typeTotal ? Math.round((row.count / typeTotal) * 100) : 0;
              const label = TYPES.find(item => item.id === row.name)?.label ?? row.name;
              return (
                <div
                  key={row.name}
                  className="stellog-share"
                  style={{ ['--share' as string]: `${Math.max(percent, 2)}%` }}
                >
                  <i />
                  <span>
                    {label} <code className="stellog-events-code">{row.name}</code>
                  </span>
                  <b>
                    {formatLongNumber(row.count)} <em>{percent}%</em>
                  </b>
                </div>
              );
            })}
            {ordered.length === 0 && <p className="stellog-empty">No events in this range.</p>}
          </div>
        </section>
        <section className="stellog-card">
          <header className="stellog-events-card-head">
            <h2>Top projects</h2>
            <span>Events</span>
          </header>
          <div className="stellog-share-list">
            {data.projects.map(project => (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                className="stellog-share"
                style={{ ['--share' as string]: `${Math.max((project.count / maxProject) * 100, 2)}%` } as CSSProperties}
              >
                <i />
                <span>{project.name}</span>
                <b>{formatLongNumber(project.count)}</b>
              </Link>
            ))}
            {data.projects.length === 0 && <p className="stellog-empty">No events in this range.</p>}
          </div>
        </section>
      </div>
      <RecentEvents data={data} expanded={expanded} demo={demo} onToggleList={onToggleList} />
    </>
  );
}

function RecentEvents({
  data,
  expanded,
  demo,
  onToggleList,
}: {
  data: EventsPayload;
  expanded: boolean;
  demo: boolean;
  onToggleList: () => void;
}) {
  const { router } = useNavigation();
  const first = data.recent[0]?.id ?? '';
  const seen = useRef(first);
  const [arrive, setArrive] = useState(false);
  useEffect(() => {
    if (!demo || !first) {
      seen.current = first;
      return;
    }
    if (seen.current && seen.current !== first) {
      setArrive(true);
      const timer = window.setTimeout(() => setArrive(false), 600);
      seen.current = first;
      return () => window.clearTimeout(timer);
    }
    seen.current = first;
  }, [demo, first]);

  return (
    <section className="stellog-card">
      <header className="stellog-events-card-head">
        <h2>Recent events</h2>
        <button type="button" className="stellog-overview-link stellog-events-all" onClick={onToggleList}>
          {expanded ? 'Show less' : 'View all'}
        </button>
      </header>
      <table className={`stellog-table stellog-events-table ${arrive ? 'is-arriving' : ''}`}>
        <thead>
          <tr>
            <th>Event</th>
            <th>Project</th>
            <th>Asset</th>
            <th>Amount</th>
            <th>When</th>
          </tr>
        </thead>
        <tbody>
          {data.recent.map(row => (
            <tr
              key={row.id}
              className="stellog-click"
              onClick={() => router.push(`/projects/${row.projectId}/ledger`)}
            >
              <td>{TYPES.find(item => item.id === row.name)?.label ?? row.name}</td>
              <td>
                {row.project}
                {row.phone ? <code className="stellog-events-code">{row.phone}</code> : null}
              </td>
              <td>{row.asset || '—'}</td>
              <td className="stellog-num">{formatAmount(row.amount)}</td>
              <td>{row.createdAt ? relativeTime(new Date(row.createdAt)) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.recent.length === 0 && <p className="stellog-empty">No events in this range.</p>}
    </section>
  );
}

function EventsChart({ data, start, end }: { data: EventsPayload; start: Date; end: Date }) {
  const { locale } = useLocale();
  const [metric, setMetric] = useState<ChartId>('all');
  const [tooltip, setTooltip] = useState<{ x: number; y: number; title: string; value: string } | null>(null);
  const fontFamily =
    typeof document === 'undefined'
      ? 'system-ui, -apple-system, "Segoe UI", sans-serif'
      : getComputedStyle(document.body).fontFamily;
  const renderXLabel = useMemo(() => renderDateLabels('day', locale), [locale]);
  const title = CHARTS.find(item => item.id === metric)?.title ?? 'Events per day';

  const chartData = useMemo(() => {
    const series = data.series.map(point => ({
      x: point.day,
      y: point[metric === 'all' ? 'events' : metric],
    }));
    const filled = generateTimeSeries(series, start, end, 'day', locale).map(point => ({
      x: point.x,
      y: point.y ?? 0,
    }));
    return {
      datasets: [
        {
          label: '',
          data: filled,
          borderColor: LINE,
          backgroundColor: 'rgba(113, 174, 255, 0.10)',
          borderWidth: 2,
          borderJoinStyle: 'round' as const,
          borderCapStyle: 'round' as const,
          pointRadius: 0,
          pointHoverRadius: 3,
          tension: 0.35,
          fill: true,
          spanGaps: false,
        },
      ],
    };
  }, [data.series, metric, start, end, locale]);

  const yAxis = useMemo(() => {
    const values = (chartData.datasets[0]?.data ?? []).map(point => point.y);
    if (values.length === 0) return { min: 0, max: 1 };
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min;
    const pad = span === 0 ? Math.max(max * 0.12, 1) : span * 0.18;
    return { min: Math.max(0, min - pad), max: max + pad };
  }, [chartData.datasets]);

  const chartOptions = useMemo(
    () => ({
      interaction: { mode: 'index' as const, intersect: false },
      plugins: { legend: { display: false }, tooltip: { intersect: false } },
      scales: {
        x: {
          type: 'timeseries' as const,
          min: chartData.datasets[0]?.data[0]?.x,
          max: chartData.datasets[0]?.data.at(-1)?.x,
          offset: false,
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: 'rgba(255,255,255,0.55)',
            maxRotation: 0,
            autoSkip: true,
            font: { family: fontFamily },
            callback: renderXLabel,
          },
        },
        y: {
          ...yAxis,
          grid: { color: 'rgba(255,255,255,0.06)' },
          border: { display: false },
          ticks: {
            color: 'rgba(255,255,255,0.55)',
            maxTicksLimit: 5,
            font: { family: fontFamily },
            callback: (tick: number) => formatLongNumber(Number(tick)),
          },
        },
      },
    }),
    [chartData.datasets, renderXLabel, fontFamily, yAxis],
  );

  return (
    <section className="stellog-card stellog-events-chart">
      <header className="stellog-events-card-head">
        <h2>{title}</h2>
        <div className="stellog-events-pills" role="group" aria-label="Event series">
          {CHARTS.map(item => (
            <button
              key={item.id}
              type="button"
              className={item.id === metric ? 'stellog-pill is-on' : 'stellog-pill'}
              aria-pressed={item.id === metric}
              onClick={() => setMetric(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>
      <div className="stellog-events-plot">
        <Chart
          type="line"
          height="280px"
          chartData={chartData}
          chartOptions={chartOptions}
          animationDuration={0}
          onTooltip={model => {
            const tip = model.tooltip;
            const point = tip?.dataPoints?.[0];
            if (!tip?.opacity || !point) {
              setTooltip(null);
              return;
            }
            setTooltip({
              x: tip.caretX,
              y: tip.caretY,
              title: String(point.raw?.x || ''),
              value: formatLongNumber(Number(point.raw?.y ?? 0)),
            });
          }}
        />
        {tooltip && (
          <div className="stellog-compare-tooltip" style={{ left: tooltip.x + 12, top: tooltip.y }}>
            <strong>{tooltip.title}</strong>
            <div>{tooltip.value}</div>
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value, trend }: { label: string; value: string; trend: string | null }) {
  return (
    <article className="stellog-card stellog-metric">
      <h2>{label}</h2>
      <p>
        <strong>{value}</strong>
        {trend && <em>{trend}</em>}
      </p>
    </article>
  );
}

function EventsFilter({
  type,
  project,
  asset,
  amountMin,
  amountMax,
  projects,
  onApply,
}: {
  type: string;
  project: string;
  asset: string;
  amountMin: number | null;
  amountMax: number | null;
  projects: Array<{ id: string; name: string }>;
  onApply: (params: Record<string, string | undefined>) => void;
}) {
  const { t, labels } = useMessages();
  const count = [type, project, asset, amountMin != null || amountMax != null ? 'amount' : ''].filter(Boolean).length;
  return (
    <DialogButton
      icon={<ListFilter />}
      label={count ? `${t(labels.filter)} · ${count}` : t(labels.filter)}
      title={t(labels.filter)}
      variant="outline"
      dialogClassName={`${styles.dialog} stellog-filter-dialog`}
    >
      {({ close }) => (
        <FilterForm
          type={type}
          project={project}
          asset={asset}
          amountMin={amountMin}
          amountMax={amountMax}
          projects={projects}
          onApply={params => {
            onApply(params);
            close();
          }}
        />
      )}
    </DialogButton>
  );
}

function FilterForm({
  type,
  project,
  asset,
  amountMin,
  amountMax,
  projects,
  onApply,
}: {
  type: string;
  project: string;
  asset: string;
  amountMin: number | null;
  amountMax: number | null;
  projects: Array<{ id: string; name: string }>;
  onApply: (params: Record<string, string | undefined>) => void;
}) {
  const { isMobile } = useMobile();
  const [draft, setDraft] = useState({
    type,
    project,
    asset,
    amountMin: amountMin == null ? '' : String(amountMin),
    amountMax: amountMax == null ? '' : String(amountMax),
  });
  const patch = (next: Partial<typeof draft>) => setDraft(current => ({ ...current, ...next }));
  return (
    <Column width={isMobile ? 'auto' : '520px'} gap="5" style={{ flex: 1, minHeight: 0 }}>
      <Column gap="4">
        <Field label="Event type">
          <Select aria-label="Event type" value={draft.type || 'all'} onChange={value => patch({ type: String(value) === 'all' ? '' : String(value) })}>
            <ListItem id="all">All</ListItem>
            {TYPES.map(item => (
              <ListItem key={item.id} id={item.id}>
                {item.label}
              </ListItem>
            ))}
          </Select>
        </Field>
        <Field label="Project">
          <Select aria-label="Project" value={draft.project || 'all'} onChange={value => patch({ project: String(value) === 'all' ? '' : String(value) })}>
            <ListItem id="all">All</ListItem>
            {projects.map(item => (
              <ListItem key={item.id} id={item.id}>
                {item.name}
              </ListItem>
            ))}
          </Select>
        </Field>
        <Field label="Asset">
          <Select aria-label="Asset" value={draft.asset || 'all'} onChange={value => patch({ asset: String(value) === 'all' ? '' : String(value) })}>
            <ListItem id="all">All</ListItem>
            <ListItem id="USDC">USDC</ListItem>
            <ListItem id="EURC">EURC</ListItem>
            <ListItem id="XLM">XLM</ListItem>
          </Select>
        </Field>
        <Field label="Amount range">
          <Grid columns="1fr 1fr" gap="2">
            <TextField aria-label="Minimum amount" value={draft.amountMin} placeholder="Minimum" onChange={value => patch({ amountMin: value })} />
            <TextField aria-label="Maximum amount" value={draft.amountMax} placeholder="Maximum" onChange={value => patch({ amountMax: value })} />
          </Grid>
        </Field>
      </Column>
      <Row alignItems="center" justifyContent="space-between" gap>
        <Button
          onPress={() => setDraft({ type: '', project: '', asset: '', amountMin: '', amountMax: '' })}
        >
          Clear all
        </Button>
        <Button
          variant="primary"
          onPress={() =>
            onApply({
              etype: draft.type || undefined,
              eproject: draft.project || undefined,
              easset: draft.asset || undefined,
              eamin: draft.amountMin || undefined,
              eamax: draft.amountMax || undefined,
            })
          }
        >
          Apply
        </Button>
      </Row>
    </Column>
  );
}

function EventChips({
  type,
  project,
  asset,
  amountMin,
  amountMax,
  projects,
  onApply,
  onClear,
}: {
  type: string;
  project: string;
  asset: string;
  amountMin: number | null;
  amountMax: number | null;
  projects: Array<{ id: string; name: string }>;
  onApply: (params: Record<string, string | undefined>) => void;
  onClear: () => void;
}) {
  const chips = [
    type ? { key: 'etype', label: 'Event type', value: TYPES.find(item => item.id === type)?.label ?? type } : null,
    project
      ? { key: 'eproject', label: 'Project', value: projects.find(item => item.id === project)?.name ?? 'Project' }
      : null,
    asset ? { key: 'easset', label: 'Asset', value: asset } : null,
    amountMin != null || amountMax != null
      ? {
          key: 'eamin',
          label: 'Amount',
          value: `${amountMin ?? '0'}–${amountMax ?? 'any'}`,
        }
      : null,
  ].filter((chip): chip is { key: string; label: string; value: string } => !!chip);
  if (!chips.length) return null;
  return (
    <Row alignItems="center" justifyContent="space-between" gap="3" wrap="wrap">
      <Row alignItems="center" gap="2" wrap="wrap">
        {chips.map(chip => (
          <FilterChip
            key={chip.key}
            name={chip.key}
            label={chip.label}
            operator="is"
            value={chip.value}
            onRemove={key => {
              if (key === 'eamin') onApply({ eamin: undefined, eamax: undefined });
              else onApply({ [key]: undefined });
            }}
          />
        ))}
      </Row>
      <Button variant="quiet" onPress={onClear}>
        Clear all
      </Button>
    </Row>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Column gap="1">
      <Label>{label}</Label>
      {children}
    </Column>
  );
}

function EventsSkeleton() {
  return (
    <div className="stellog-events-skeleton" aria-hidden="true">
      <div className="stellog-cards">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="stellog-card stellog-shimmer" style={{ height: 92 }} />
        ))}
      </div>
      <div className="stellog-card stellog-shimmer" style={{ height: 360 }} />
    </div>
  );
}

function percentTrend(current: number, previous: number) {
  if (!previous) return null;
  const delta = Math.round(((current - previous) / previous) * 100);
  if (!delta) return null;
  return `${delta > 0 ? '+' : ''}${delta}%`;
}

function pointsTrend(current: number, previous: number) {
  const delta = Math.round((current - previous) * 1000) / 10;
  if (!delta) return null;
  return `${delta > 0 ? '+' : ''}${delta.toFixed(1)} pts`;
}

function formatAmount(amount: string | null) {
  if (!amount) return '—';
  const value = Number(amount);
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function isType(value: string | undefined): value is LedgerName {
  return TYPES.some(item => item.id === value);
}

function isUuid(value: string | undefined) {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function numberParam(value: string | undefined) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
