import { describe, expect, it } from 'vitest';
import { trendTarget } from '@/stellog/demo-series';
import { clockAudience, clockLedger, clockProject, clockSeries, isClockProject } from '@/stellog/demo-clock';
import type { OperatorProject } from '@/stellog/operator-report';

const NOW = new Date('2026-12-11T18:00:00.000Z');
const START = new Date('2026-11-11T00:00:00.000Z');
const END = new Date('2026-12-11T18:00:00.000Z');

function project(name: string, requests = 10): OperatorProject {
  return {
    id: `team:${name}`,
    type: 'team',
    name,
    status: 'active',
    properties: 2,
    pendingProperties: 0,
    sites: 1,
    apis: 1,
    websiteIds: [`${name}-site`],
    domain: null,
    pageviews: requests,
    visitors: 1,
    requests,
    errors: 1,
    errorRate: 0.1,
    pageviewsPrevious: 100,
    visitorsPrevious: 100,
    requestsPrevious: 100,
    pageviewsGrowth: -0.9,
    visitorsGrowth: -0.9,
    requestsGrowth: -0.9,
    p50: 10,
    p95: 20,
    p50Capped: false,
    p95Capped: false,
  };
}

describe('demo clock', () => {
  it('leaves Obba and unknown projects on their stored numbers', () => {
    const obba = project('Obba', 173725);
    const fresh = project('Project-S', 38);
    expect(isClockProject('Obba')).toBe(false);
    expect(isClockProject('Project-S')).toBe(false);
    expect(clockProject(obba, START, END, NOW)).toEqual(obba);
    expect(clockProject(fresh, START, END, NOW)).toEqual(fresh);
  });

  it('rebuilds a sample project through today and keeps its own trend', () => {
    const row = clockProject(project('XCCY', 1), START, END, NOW);
    expect(row.requests).toBeGreaterThan(1000);
    expect(row.pageviews).toBeGreaterThan(0);
    expect(row.requestsGrowth).toBeCloseTo(trendTarget('XCCY'), 5);
    expect(row.pageviewsGrowth).toBeCloseTo(trendTarget('XCCY'), 5);
    expect(row.p95).not.toBe(20);
  });

  it('grows the current day as the clock moves', () => {
    const morning = new Date('2026-12-11T02:00:00.000Z');
    const evening = new Date('2026-12-11T22:00:00.000Z');
    const early = clockProject(project('Sava'), START, END, morning).requests;
    const late = clockProject(project('Sava'), START, END, evening).requests;
    expect(late).toBeGreaterThan(early);
  });

  it('sizes the audience from the same pageview total', () => {
    const views = clockProject(project('Pipeline'), START, END, NOW).pageviews;
    const audience = clockAudience(views, Math.round(views * 0.42));
    expect(audience.path[0]?.x).toBe('/');
    expect(audience.path.reduce((sum, row) => sum + row.y, 0)).toBeGreaterThan(views * 0.9);
    expect(audience.referrer.map(row => row.x)).toContain('stellar.org');
  });

  it('fills ledger events for a sample project and leaves Obba empty', () => {
    const start = new Date('2026-11-11T00:00:00.000Z');
    const rows = clockLedger(
      [
        { id: 'xccy-site', projectId: 'xccy', name: 'XCCY' },
        { id: 'obba-site', projectId: 'obba', name: 'Obba' },
      ],
      start,
      END,
      NOW,
    );
    expect(rows.some(row => row.project === 'Obba')).toBe(false);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.some(row => row.name === 'tx_sent' && row.amount)).toBe(true);
    expect(rows.every(row => row.createdAt <= NOW.toISOString())).toBe(true);
    expect(clockLedger([{ id: 'xccy-site', projectId: 'xccy', name: 'XCCY' }], start, END, NOW)).toEqual(
      rows.filter(row => row.project === 'XCCY'),
    );
  });

  it('returns a chart point for each day in the window', () => {
    const series = clockSeries(['JetPad'], START, END, NOW);
    expect(series.length).toBeGreaterThan(20);
    expect(series.at(-1)?.t.startsWith('2026-12-11')).toBe(true);
    expect(series.reduce((sum, point) => sum + point.api, 0)).toBeGreaterThan(0);
  });
});
