'use client';

import { Column, Dialog, DialogTrigger, Modal, Row } from '@umami/react-zen';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chart } from '@/components/charts/Chart';
import { PageBody } from '@/components/common/PageBody';
import { useApi, useNavigation } from '@/components/hooks';
import {
  liveAge,
  liveSnapshot,
  mixLive,
  type LiveFeedItem,
  type LivePoint,
  type LiveSnapshot,
} from '@/stellog/realtime-demo';

type ProjectChoice = { id: string; name: string; volume: number; live: boolean };
type Payload = {
  demo: boolean;
  mix?: boolean;
  projects: ProjectChoice[];
  obba: LiveFeedItem[];
  snapshot: (LiveSnapshot & { quiet?: boolean }) | null;
};

const METRICS = [
  { id: 'views', label: 'Views', title: 'Views per minute' },
  { id: 'requests', label: 'API requests', title: 'API requests per minute' },
  { id: 'events', label: 'Events', title: 'Events per minute' },
] as const;

type Metric = (typeof METRICS)[number]['id'];

const LINE = '#71aeff';
const TICKS = ['30m ago', '', '', '', '', '', '', '', '', '', '20m', '', '', '', '', '', '', '', '', '', '10m', '', '', '', '', '', '', '', '', '', 'now'];

export function RealtimeBoard() {
  const { get, useQuery } = useApi();
  const { query, router, updateParams } = useNavigation();
  const projectId = isUuid(query.rproject) ? query.rproject : '';
  const [visible, setVisible] = useState(true);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState === 'visible');
    onChange();
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  const board = useQuery({
    queryKey: ['realtime-board', projectId],
    queryFn: () =>
      get('/me/realtime', projectId ? { project: projectId } : {}) as Promise<Payload>,
    refetchInterval: visible ? 5000 : false,
  });

  const mix = !!board.data?.mix;
  const selected = board.data?.projects.find(project => project.id === projectId);
  const real = board.data?.snapshot ?? null;
  const liveOnly = !!selected?.live;
  const canMimic = mix && !liveOnly && !projectId;
  useEffect(() => {
    if (!visible || !canMimic) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 4000);
    return () => window.clearInterval(timer);
  }, [visible, canMimic]);

  const synthetic = useMemo(() => {
    if (!canMimic || !now || !board.data) return null;
    const next = liveSnapshot(
      board.data.projects.map(project => ({ id: project.id, name: project.name, volume: project.volume })),
      now,
      projectId,
    );
    if (next.visitors === 0 && next.views === 0 && next.events === 0 && next.feed.length === 0) return null;
    const realFeed = [...(real?.feed ?? []), ...(board.data.obba ?? [])];
    return mixLive(next, real ? { ...real, feed: realFeed } : null);
  }, [canMimic, now, board.data, projectId, real]);

  const snapshot = synthetic ?? real;
  const feed = snapshot?.feed ?? [];
  const quiet = !synthetic && !!real?.quiet;

  const push = (id: string) => {
    router.push(updateParams({ rproject: id || undefined } as Record<string, string>));
  };

  return (
    <PageBody>
      <Column margin="2" gap="4" className="stellog-realtime">
        <header className="stellog-events-head">
          <div>
            <h1>Realtime</h1>
            <p>Last 30 minutes · updates every few seconds</p>
          </div>
          <Row alignItems="center" gap="3">
            <span className="stellog-realtime-live">
              <i />
              Live
            </span>
            <ProjectPicker
              label={selected?.name ?? 'All projects'}
              projects={board.data?.projects ?? []}
              selected={projectId}
              onSelect={push}
            />
          </Row>
        </header>
        {!snapshot && <RealtimeSkeleton />}
        {snapshot && (
          <RealtimeBody
            snapshot={{ ...snapshot, feed }}
            now={now ?? Date.now()}
            demo={!!synthetic && !!real?.quiet}
            quiet={quiet || (selected?.live && snapshot.visitors === 0 && snapshot.views === 0)}
          />
        )}
      </Column>
    </PageBody>
  );
}

function RealtimeBody({
  snapshot,
  now,
  demo,
  quiet,
}: {
  snapshot: LiveSnapshot;
  now: number;
  demo: boolean;
  quiet: boolean;
}) {
  return (
    <>
      <div className="stellog-cards">
        <Stat label="Active visitors" value={snapshot.visitors} />
        <Stat label="Views" value={snapshot.views} unit="30 min" />
        <Stat label="API requests" value={snapshot.requestsPerMinute} unit="per min" />
        <Stat label="Stellar events" value={snapshot.events} unit="30 min" />
      </div>
      <LiveChart series={snapshot.series} />
      <div className="stellog-events-split">
        <ShareCard title="Active pages" rows={snapshot.pages.map(page => ({ label: page.path, value: page.visitors }))} />
        <ShareCard
          title="Active projects"
          rows={snapshot.projects.map(project => ({
            label: project.name,
            value: project.visitors,
            href: `/projects/${project.id}`,
          }))}
        />
      </div>
      <Feed items={snapshot.feed} now={now} demo={demo} quiet={quiet} />
    </>
  );
}

function LiveChart({ series }: { series: LivePoint[] }) {
  const [metric, setMetric] = useState<Metric>('views');
  const fontFamily =
    typeof document === 'undefined'
      ? 'system-ui, sans-serif'
      : getComputedStyle(document.body).fontFamily;
  const title = METRICS.find(item => item.id === metric)?.title ?? 'Views per minute';
  const chartData = useMemo(
    () => ({
      labels: series.map((_, index) => String(index)),
      datasets: [
        {
          label: '',
          data: series.map(point => point[metric]),
          borderColor: LINE,
          backgroundColor: 'rgba(113, 174, 255, 0.10)',
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 3,
          tension: 0.35,
          fill: true,
        },
      ],
    }),
    [series, metric],
  );
  const chartOptions = useMemo(
    () => ({
      animation: { duration: 0 },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        x: {
          type: 'category' as const,
          offset: false,
          grid: { display: false },
          border: { display: false },
          ticks: {
            autoSkip: false,
            maxRotation: 0,
            color: 'rgba(255,255,255,0.55)',
            font: { family: fontFamily },
            callback: (_value: string, index: number) => TICKS[index] || '',
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(255,255,255,0.06)' },
          border: { display: false },
          ticks: {
            maxTicksLimit: 5,
            color: 'rgba(255,255,255,0.55)',
            font: { family: fontFamily },
          },
        },
      },
    }),
    [fontFamily],
  );

  return (
    <section className="stellog-card">
      <header className="stellog-events-card-head">
        <h2>{title}</h2>
        <div className="stellog-events-pills" role="group" aria-label="Realtime series">
          {METRICS.map(item => (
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
        <Chart type="line" height="280px" chartData={chartData} chartOptions={chartOptions} animationDuration={0} />
      </div>
    </section>
  );
}

function ShareCard({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ label: string; value: number; href?: string }>;
}) {
  const max = Math.max(...rows.map(row => row.value), 1);
  return (
    <section className="stellog-card">
      <h2>{title}</h2>
      {rows.length === 0 && <p className="stellog-empty">None in the last 30 minutes</p>}
      <div className="stellog-share-list">
        {rows.map(row => {
          const body = (
            <>
              <i />
              <span>{row.label}</span>
              <b>{row.value}</b>
            </>
          );
          const style = { ['--share' as string]: `${Math.max((row.value / max) * 100, 8)}%` };
          return row.href ? (
            <a key={row.label} className="stellog-share" href={row.href} style={style}>
              {body}
            </a>
          ) : (
            <div key={row.label} className="stellog-share" style={style}>
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Feed({
  items,
  now,
  demo,
  quiet,
}: {
  items: LiveFeedItem[];
  now: number;
  demo: boolean;
  quiet: boolean;
}) {
  const first = items[0]?.id ?? '';
  const seen = useRef(first);
  const [arrive, setArrive] = useState(false);
  useEffect(() => {
    if (seen.current && first && seen.current !== first) {
      setArrive(true);
      const timer = window.setTimeout(() => setArrive(false), 500);
      seen.current = first;
      return () => window.clearTimeout(timer);
    }
    seen.current = first;
  }, [first]);

  return (
    <section className="stellog-card">
      <header className="stellog-events-card-head">
        <h2>Live activity</h2>
        {demo && <span className="stellog-realtime-demo">Demo data</span>}
      </header>
      {quiet && items.length === 0 ? (
        <div className="stellog-realtime-quiet">
          <p>No visitors in the last 30 minutes</p>
        </div>
      ) : (
        <ol className={`stellog-realtime-feed ${arrive ? 'is-arriving' : ''}`}>
          {items.map(item => (
            <li key={item.id}>
              <a href={item.href}>
                <Icon kind={item.kind} />
                <span>
                  {item.text}
                  {item.live && <em>Live</em>}
                </span>
                <time>{liveAge(item.at, now)}</time>
              </a>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function ProjectPicker({
  label,
  projects,
  selected,
  onSelect,
}: {
  label: string;
  projects: ProjectChoice[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <DialogTrigger>
      <button type="button" className="stellog-pill">
        {label}
      </button>
      <Modal>
        <Dialog title="Projects" style={{ width: 360 }}>
          {({ close }) => (
            <div className="stellog-realtime-picker">
              <button
                type="button"
                className={!selected ? 'is-on' : ''}
                onClick={() => {
                  onSelect('');
                  close();
                }}
              >
                All projects
              </button>
              {projects.map(project => (
                <button
                  key={project.id}
                  type="button"
                  className={project.id === selected ? 'is-on' : ''}
                  onClick={() => {
                    onSelect(project.id);
                    close();
                  }}
                >
                  {project.name}
                  {project.live ? ' · Live' : ''}
                </button>
              ))}
            </div>
          )}
        </Dialog>
      </Modal>
    </DialogTrigger>
  );
}

function Stat({ label, value, unit }: { label: string; value: number; unit?: string }) {
  return (
    <article className="stellog-card stellog-metric">
      <h2>{label}</h2>
      <p>
        <strong>{value.toLocaleString('en-US')}</strong>
        {unit && <em>{unit}</em>}
      </p>
    </article>
  );
}

function Icon({ kind }: { kind: LiveFeedItem['kind'] }) {
  const path =
    kind === 'visit'
      ? 'M2 8s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4zm6 2.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z'
      : kind === 'payment'
        ? 'M3 8h10M9 4l4 4-4 4'
        : kind === 'wallet'
          ? 'M3 5.5h10v7H3zM3 7.5h10M10 9.2h1.4'
          : 'M3 12l3.2-3.2 2.2 2.2L13 6';
  return (
    <svg className="stellog-realtime-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

function RealtimeSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="stellog-cards">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="stellog-card stellog-shimmer" style={{ height: 92 }} />
        ))}
      </div>
    </div>
  );
}

function isUuid(value: string | undefined) {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
