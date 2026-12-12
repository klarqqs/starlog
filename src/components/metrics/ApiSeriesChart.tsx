'use client';

import { useCallback, useMemo, useState } from 'react';
import { Chart } from '@/components/charts/Chart';
import { useLocale, useTimezone } from '@/components/hooks';
import { renderDateLabels } from '@/lib/charts';
import { generateTimeSeries } from '@/lib/date';
import { formatLongNumber } from '@/lib/format';

type Point = { x: string; requests: number; errors: number; p95: number | null };
type Metric = 'requests' | 'error' | 'p95';

const LABEL: Record<Metric, string> = {
  requests: 'Requests',
  error: 'Error rate',
  p95: 'p95',
};

const TITLE: Record<Metric, string> = {
  requests: 'Requests',
  error: 'Error rate',
  p95: 'p95 latency',
};

const SUFFIX: Record<Metric, string> = {
  requests: '',
  error: ' (%)',
  p95: ' (ms)',
};

const LINE = '#71aeff';

const crosshairPlugin = {
  id: 'stellogApiCrosshair',
  afterDatasetsDraw(chart: {
    ctx: CanvasRenderingContext2D;
    chartArea: { top: number; bottom: number };
    getActiveElements: () => Array<{ element: { x: number } }>;
  }) {
    const active = chart.getActiveElements()[0];
    if (!active) return;
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(active.element.x, chartArea.top);
    ctx.lineTo(active.element.x, chartArea.bottom);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.stroke();
    ctx.restore();
  },
};

function chartHour(value: string, timeZone: string) {
  if (!value.endsWith('Z')) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '00';
  const hour = part('hour') === '24' ? '00' : part('hour');
  return `${part('year')}-${part('month')}-${part('day')}T${hour}:${part('minute')}:${part('second')}.000Z`;
}

/** The bucket that contains now is still open, so the line stops at the previous one. */
function completeEnd(end: Date, unit: string) {
  const span = unit === 'hour' || unit === 'minute' ? 3_600_000 : 86_400_000;
  const now = Date.now();
  const open = Math.floor(now / span) * span;
  const closed = new Date(open - 1);
  return closed.getTime() < end.getTime() ? closed : end;
}

function axis(values: number[], fromZero: boolean) {
  if (fromZero || values.length === 0) return { min: 0, beginAtZero: true };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const pad = span === 0 ? Math.max(Math.abs(max) * 0.12, 0.05) : span * 0.18;
  return { min: Math.max(0, min - pad), max: max + pad };
}

/** One line for requests, error rate, or p95. The title follows the pill. */
export function ApiSeriesChart({
  points,
  start,
  end,
  unit,
}: {
  points: Point[];
  start: Date;
  end: Date;
  unit: string;
}) {
  const { locale } = useLocale();
  const { timezone, canonicalizeTimezone } = useTimezone();
  const zone = canonicalizeTimezone(timezone);
  const [metric, setMetric] = useState<Metric>('requests');
  const [tooltip, setTooltip] = useState<{ x: number; y: number; title: string; value: string } | null>(null);
  const hourly = unit === 'hour' || unit === 'minute';
  const grain = hourly ? 'hour' : 'day';
  const title = `${TITLE[metric]} per ${grain}${SUFFIX[metric]}`;
  const fontFamily =
    typeof document === 'undefined'
      ? 'system-ui, -apple-system, "Segoe UI", sans-serif'
      : getComputedStyle(document.body).fontFamily;
  const renderXLabel = useMemo(() => renderDateLabels(unit, locale), [unit, locale]);
  const plotEnd = completeEnd(end, unit);

  const chartData = useMemo(() => {
    const series = points.map(point => {
      const requests = point.requests || 0;
      const y =
        metric === 'requests'
          ? requests
          : metric === 'error'
            ? requests === 0
              ? null
              : (point.errors / requests) * 100
            : point.p95;
      return {
        x: hourly ? chartHour(point.x, zone) : point.x,
        y,
      };
    });
    const data = generateTimeSeries(
      series.filter((point): point is { x: string; y: number } => point.y != null),
      start,
      plotEnd,
      unit,
      locale,
    );
    return {
      datasets: [
        {
          label: '',
          data,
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
  }, [points, metric, start, plotEnd, unit, locale, zone, hourly]);

  const yAxis = useMemo(() => {
    const values = (chartData.datasets[0]?.data ?? [])
      .map(point => point.y)
      .filter((value): value is number => value != null);
    return axis(values, metric === 'requests');
  }, [chartData.datasets, metric]);

  const onTooltip = useCallback(
    (model: {
      tooltip?: { opacity: number; caretX: number; caretY: number; dataPoints?: Array<{ raw?: { x?: string; y?: number | null } }> };
    }) => {
      const tip = model.tooltip;
      const point = tip?.dataPoints?.[0];
      if (!tip?.opacity || !point) {
        setTooltip(null);
        return;
      }
      const value = point.raw?.y;
      const text =
        value == null
          ? '—'
          : metric === 'requests'
            ? formatLongNumber(value)
            : metric === 'error'
              ? `${Math.round(value * 10) / 10}%`
              : `${Math.round(value)} ms`;
      setTooltip({
        x: tip.caretX,
        y: tip.caretY,
        title: String(point.raw?.x || ''),
        value: text,
      });
    },
    [metric],
  );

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
            callback: (value: number) =>
              metric === 'requests'
                ? formatLongNumber(Number(value))
                : metric === 'error'
                  ? `${Math.round(Number(value) * 10) / 10}%`
                  : `${Math.round(Number(value))}`,
          },
        },
      },
    }),
    [chartData.datasets, renderXLabel, fontFamily, yAxis, metric],
  );

  return (
    <section className="stellog-card stellog-chart-card">
      <header>
        <h2>{title}</h2>
        <div className="stellog-segment" role="group" aria-label="Chart metric">
          {(['requests', 'error', 'p95'] as const).map(item => (
            <button key={item} type="button" aria-pressed={metric === item} onClick={() => setMetric(item)}>
              {LABEL[item]}
            </button>
          ))}
        </div>
      </header>
      <div className="stellog-overview-plot">
        <Chart
          type="line"
          height="280px"
          chartData={chartData}
          chartOptions={chartOptions}
          animationDuration={0}
          onTooltip={onTooltip}
          chartPlugins={[crosshairPlugin]}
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
