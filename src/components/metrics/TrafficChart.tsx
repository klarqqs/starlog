'use client';

import { useCallback, useMemo, useState } from 'react';
import { Chart } from '@/components/charts/Chart';
import { useLocale, useTimezone } from '@/components/hooks';
import { generateTimeSeries } from '@/lib/date';
import { formatLongNumber } from '@/lib/format';
import { renderDateLabels } from '@/lib/charts';

type Point = { t: string; site: number; visitors?: number; api?: number };
type Metric = 'api' | 'pageviews' | 'visitors';

const METRIC_LABEL: Record<Metric, string> = {
  api: 'API requests',
  pageviews: 'Pageviews',
  visitors: 'Visitors',
};

const METRIC_TITLE: Record<Metric, string> = {
  api: 'Requests',
  pageviews: 'Pageviews',
  visitors: 'Visitors',
};

const LINE = '#71aeff';

/** UTC hour stamps become the viewer's wall clock, marked with Z the way the chart reads buckets. */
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

const crosshairPlugin = {
  id: 'stellogOverviewCrosshair',
  afterDatasetsDraw(chart: { ctx: CanvasRenderingContext2D; chartArea: { top: number; bottom: number }; getActiveElements: () => Array<{ element: { x: number } }> }) {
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

/** One line for the operator overview. The title follows the selected metric. */
export function TrafficChart({
  points,
  start,
  end,
  unit,
  metrics = ['api', 'pageviews'],
  height = '280px',
}: {
  points: Point[];
  start: Date;
  end: Date;
  unit: string;
  metrics?: Metric[];
  height?: string;
}) {
  const { locale } = useLocale();
  const { timezone, canonicalizeTimezone } = useTimezone();
  const zone = canonicalizeTimezone(timezone);
  const [metric, setMetric] = useState<Metric>(metrics[0] ?? 'api');
  const [tooltip, setTooltip] = useState<{ x: number; y: number; title: string; value: string } | null>(null);
  const hourly = unit === 'hour' || unit === 'minute';
  const title = `${METRIC_TITLE[metric]} per ${hourly ? 'hour' : 'day'}`;
  const fontFamily =
    typeof document === 'undefined'
      ? 'system-ui, -apple-system, "Segoe UI", sans-serif'
      : getComputedStyle(document.body).fontFamily;
  const renderXLabel = useMemo(() => renderDateLabels(unit, locale), [unit, locale]);
  const plotEnd = hourly ? new Date(Math.min(end.getTime(), Date.now())) : end;

  const chartData = useMemo(() => {
    const series = points.map(point => ({
      x: chartHour(point.t, zone),
      y: metric === 'api' ? point.api || 0 : metric === 'visitors' ? point.visitors || 0 : point.site || 0,
    }));
    const data = generateTimeSeries(series, start, plotEnd, unit, locale).map(point => ({
      ...point,
      y: point.y ?? 0,
    }));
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
  }, [points, metric, start, plotEnd, unit, locale, zone]);

  const onTooltip = useCallback((model: { tooltip?: { opacity: number; caretX: number; caretY: number; dataPoints?: Array<{ raw?: { x?: string; y?: number | null } }> } }) => {
    const tip = model.tooltip;
    const point = tip?.dataPoints?.[0];
    if (!tip?.opacity || !point) {
      setTooltip(null);
      return;
    }
    const value = point.raw?.y;
    setTooltip({
      x: tip.caretX,
      y: tip.caretY,
      title: String(point.raw?.x || ''),
      value: value == null ? '—' : formatLongNumber(value),
    });
  }, []);

  const chartOptions = useMemo(
    () => ({
      interaction: { mode: 'index' as const, intersect: false },
      plugins: { tooltip: { intersect: false } },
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
          min: 0,
          beginAtZero: true,
          grid: { color: 'rgba(255,255,255,0.06)' },
          border: { display: false },
          ticks: {
            color: 'rgba(255,255,255,0.55)',
            maxTicksLimit: 6,
            font: { family: fontFamily },
            callback: (value: number) => formatLongNumber(Number(value)),
          },
        },
      },
    }),
    [chartData.datasets, renderXLabel, fontFamily],
  );

  return (
    <section className="stellog-card stellog-chart-card">
      <header>
        <h2>{title}</h2>
        <div className="stellog-segment" role="group" aria-label="Chart metric">
          {metrics.map(item => (
            <button key={item} type="button" aria-pressed={metric === item} onClick={() => setMetric(item)}>
              {METRIC_LABEL[item]}
            </button>
          ))}
        </div>
      </header>
      <div className="stellog-overview-plot" style={{ height }}>
        <Chart
          type="line"
          height={height}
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
