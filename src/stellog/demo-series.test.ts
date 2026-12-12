import { describe, expect, test } from 'vitest';
import { DEMO_PROJECTS } from '../../scripts/demo-projects';
import {
  demoPoint,
  displayedTrend,
  errorRateFor,
  HISTORY_DAYS,
  hourPhase,
  hourWeights,
  hourlySeries,
  isSlowProject,
  latencyOf,
  projectLatency,
  routeLatency,
  splitRouteErrors,
  splitRoutes,
  statusMix,
  stableUuid,
  trendTarget,
  eventCounts,
  ledgerDay,
  walletWindow,
  walletsForDay,
  windowGrowth,
  windowTotals,
} from './demo-series';

const NOW = new Date('2026-11-18T18:00:00Z');
const synthetic = DEMO_PROJECTS.map((project, index) => ({ ...project, index })).filter(
  project => project.name !== 'Obba',
);

function kindFor(): 'both' {
  return 'both';
}

describe('demo series', () => {
  test('gives every project its own volume', () => {
    const views = synthetic.map(project =>
      windowTotals(project.name, project.index, kindFor(), 30, 0, NOW).pageviews,
    );
    const requests = synthetic.map(project =>
      windowTotals(project.name, project.index, kindFor(), 30, 0, NOW).requests,
    );
    expect(views.every(value => value > 0)).toBe(true);
    expect(requests.every(value => value > 0)).toBe(true);
    expect(new Set(views).size).toBe(views.length);
    expect(new Set(requests).size).toBe(requests.length);
    expect(synthetic.filter(project => project.name === 'Obba')).toHaveLength(0);
  });

  test('keeps a full previous window and a sane trend', () => {
    expect(HISTORY_DAYS).toBeGreaterThanOrEqual(365 * 2);
    for (const project of synthetic) {
      const kind = kindFor();
      for (const days of [30, 90, 365]) {
        const growth = windowGrowth(project.name, project.index, kind, days, NOW);
        expect(growth).not.toBeNull();
        expect(growth!).toBeGreaterThanOrEqual(-0.08);
        expect(growth!).toBeLessThanOrEqual(0.4);
      }
    }
  });

  test('keeps errors and latency in the presentation range', () => {
    const slow = synthetic.filter(project => isSlowProject(project.name));
    expect(slow.map(project => project.name).sort()).toEqual(['JetPad', 'Liqvid']);
    for (const project of synthetic) {
      expect(errorRateFor(project.index)).toBeGreaterThanOrEqual(0.003);
      expect(errorRateFor(project.index)).toBeLessThanOrEqual(0.014);
      const totals = windowTotals(project.name, project.index, 'both', 90, 0, NOW);
      expect(totals.rate).toBeGreaterThanOrEqual(0.003);
      expect(totals.rate).toBeLessThanOrEqual(0.014);
      const latency = projectLatency(project.name);
      expect(latency.p50).toBeGreaterThanOrEqual(20);
      expect(latency.p50).toBeLessThanOrEqual(45);
      expect(latency.p95).toBeGreaterThanOrEqual(60);
      expect(latency.p95).toBeLessThan(250);
      const recovered = latencyOf(1000, latency.p50, latency.p95);
      expect(recovered.p50).toBeGreaterThan(15);
      expect(recovered.p95).toBeLessThan(1000);
      const health = routeLatency(project.name, '/health');
      const payments = routeLatency(project.name, '/payments/{id}');
      const write = routeLatency(project.name, 'POST /payments');
      expect(health.p50).toBeLessThan(payments.p50);
      expect(health.p95).toBeLessThan(payments.p95);
      expect(write.p95).toBeGreaterThan(payments.p95);
      expect(health.p95).toBeLessThan(80);
      expect(write.p95).toBeLessThan(230);
    }
    const slowWrite = routeLatency('JetPad', 'POST /payments').p95;
    expect(slowWrite).toBeGreaterThan(180);
  });

  test('splits routes and statuses so they add up to the project totals', () => {
    const total = 100000;
    const errors = 1200;
    const routes = splitRoutes(total);
    const routeErrors = splitRouteErrors(routes, errors);
    expect(routes.reduce((sum, count) => sum + count, 0)).toBe(total);
    expect(routeErrors.reduce((sum, count) => sum + count, 0)).toBe(errors);
    const health = routes.length - 1;
    const write = 3;
    expect((routeErrors[health] ?? 0) / (routes[health] ?? 1)).toBeLessThan(0.002);
    expect((routeErrors[write] ?? 0) / (routes[write] ?? 1)).toBeGreaterThan(0.014);
    const mix = statusMix(total, errors);
    const share = (match: (code: number) => boolean) =>
      mix.filter(([code]) => match(code)).reduce((sum, [, count]) => sum + count, 0) / total;
    expect(mix.reduce((sum, [, count]) => sum + count, 0)).toBe(total);
    expect(share(code => code >= 400)).toBeCloseTo(0.012, 5);
    expect(share(code => code >= 200 && code < 300)).toBeCloseTo(0.981, 3);
    expect(share(code => code >= 300 && code < 400)).toBeCloseTo(0.007, 3);
    expect(share(code => code >= 400 && code < 500)).toBeCloseTo(0.005, 3);
    expect(share(code => code >= 500)).toBeCloseTo(0.007, 3);
    const by = Object.fromEntries(mix);
    expect(by[200] / total).toBeCloseTo(0.961, 3);
    expect(by[201] / total).toBeCloseTo(0.02, 3);
  });

  test('gives a busier site more API calls', () => {
    for (const project of synthetic) {
      const point = demoPoint(project.name, project.index, 'both', HISTORY_DAYS - 1, NOW);
      expect(point.requests).toBeGreaterThan(point.pageviews);
      expect(point.pageviews).toBeGreaterThan(0);
    }
  });

  test('spreads 30-day trends across projects', () => {
    const trends = synthetic.map(project => trendTarget(project.name));
    expect(Math.min(...trends)).toBeGreaterThanOrEqual(0.03);
    expect(Math.max(...trends)).toBeLessThanOrEqual(0.4);
    expect(Math.max(...trends)).toBeGreaterThan(0.2);
    expect(new Set(trends.map(value => value.toFixed(2))).size).toBeGreaterThan(8);
  });

  test('gives top projects 15 to 60 wallets from the ledger series', () => {
    for (const name of ['Pipeline', 'Sava', 'JetPad', 'XCCY']) {
      const { current, previous } = walletWindow(name);
      expect(current).toBeGreaterThanOrEqual(15);
      expect(current).toBeLessThanOrEqual(60);
      expect(previous).toBeGreaterThan(0);
      expect(previous).toBeLessThan(current);
      let recent = 0;
      let prior = 0;
      for (let day = HISTORY_DAYS - 30; day < HISTORY_DAYS; day += 1) recent += walletsForDay(name, day);
      for (let day = HISTORY_DAYS - 60; day < HISTORY_DAYS - 30; day += 1) prior += walletsForDay(name, day);
      expect(recent).toBe(current);
      expect(prior).toBe(previous);
    }
  });

  test('gives each project its own hourly curve and keeps the day total', () => {
    const names = ['Pipeline', 'Sava', 'JetPad', 'XCCY', 'Sorted', 'Liqvid'];
    const curves = names.map(name => hourWeights(name, 40).map(weight => weight.toFixed(5)).join(','));
    expect(new Set(curves).size).toBe(names.length);
    expect(names.every(name => Math.abs(hourPhase(name)) === 1 || Math.abs(hourPhase(name)) === 2)).toBe(
      true,
    );
    for (const name of names) {
      const weights = hourWeights(name, 40);
      const peak = weights.indexOf(Math.max(...weights));
      expect(peak).toBeGreaterThanOrEqual(11);
      expect(peak).toBeLessThanOrEqual(18);
      let decreases = 0;
      for (let hour = 1; hour < weights.length; hour += 1) {
        if ((weights[hour] ?? 0) < (weights[hour - 1] ?? 0)) decreases += 1;
      }
      expect(decreases).toBeGreaterThan(2);
      expect(decreases).toBeLessThan(22);
      const point = demoPoint(name, 3, 'both', HISTORY_DAYS - 40, NOW);
      const series = hourlySeries(name, 3, 'both', HISTORY_DAYS - 40, NOW);
      expect(series.requests.reduce((sum, count) => sum + count, 0)).toBe(point.requests);
      expect(series.pageviews.reduce((sum, count) => sum + count, 0)).toBe(point.pageviews);
      expect(series.errors.reduce((sum, count) => sum + count, 0)).toBe(point.errors);
      const quiet = [1, 2, 3, 4, 5].reduce((sum, hour) => sum + (series.requests[hour] ?? 0), 0);
      const busy = [13, 14, 15, 16].reduce((sum, hour) => sum + (series.requests[hour] ?? 0), 0);
      expect(busy).toBeGreaterThan(quiet);
    }
    const day = HISTORY_DAYS - 40;
    const requests = (name: string) => demoPoint(name, 0, 'both', day, NOW).requests;
    expect(requests('Pipeline')).toBeGreaterThan(requests('Sava') * 1.1);
    expect(requests('Sava')).toBeGreaterThan(requests('JetPad') * 1.1);
    expect(requests('JetPad')).toBeGreaterThan(requests('XCCY') * 1.1);
    expect(requests('Pipeline')).toBeGreaterThan(2800);
    expect(requests('Pipeline')).toBeLessThan(5200);
    expect(requests('Liqvid')).toBeGreaterThan(250);
    expect(requests('Liqvid')).toBeLessThan(900);
    const ranked = [...synthetic]
      .map(project => ({
        name: project.name,
        requests: windowTotals(project.name, project.index, 'both', 30, 0, NOW).requests,
      }))
      .sort((left, right) => right.requests - left.requests);
    for (let index = 0; index < 9; index += 1) {
      const higher = ranked[index]?.requests ?? 0;
      const lower = ranked[index + 1]?.requests ?? 1;
      expect(higher).toBeGreaterThan(lower * 1.1);
    }
    expect(ranked[0]?.requests ?? 0).toBeGreaterThan(100000);
    expect(ranked.at(-1)?.requests ?? 0).toBeLessThan(20000);
  });

  test('sizes ledger events from the wallet series', () => {
    const totals = { tx_sent: 0, tx_received: 0, trustline_added: 0, wallet_created: 0 };
    for (const project of synthetic) {
      const window = walletWindow(project.name);
      const counts = eventCounts(window.current);
      expect(counts.wallet_created).toBe(window.current);
      const values = Object.values(counts);
      expect(new Set(values).size).toBe(4);
      const total = values.reduce((sum, value) => sum + value, 0);
      const percents = values.map(value => Math.round((value / total) * 100));
      expect(new Set(percents).size).toBe(4);
      expect(counts.tx_sent).toBeGreaterThan(counts.tx_received);
      expect(counts.tx_received).toBeGreaterThan(counts.trustline_added);
      let wallets = 0;
      const byDay = Array.from({ length: 30 }, () => 0);
      for (let day = HISTORY_DAYS - 30; day < HISTORY_DAYS; day += 1) {
        const events = ledgerDay(project.name, day, HISTORY_DAYS, NOW);
        expect(events.filter(event => event.type === 'wallet_created')).toHaveLength(
          walletsForDay(project.name, day, HISTORY_DAYS),
        );
        wallets += events.filter(event => event.type === 'wallet_created').length;
        byDay[day - (HISTORY_DAYS - 30)] = events.length;
        for (const event of events) {
          if (event.type === 'tx_sent' || event.type === 'tx_received') {
            expect(event.amount).toMatch(/^\d+\.\d{2}$/);
            expect(event.amount?.endsWith('0')).toBe(false);
            expect(['USDC', 'EURC', 'XLM']).toContain(event.asset);
          } else {
            expect(event.amount).toBeNull();
          }
        }
      }
      expect(wallets).toBe(window.current);
      expect(byDay[0]).toBeGreaterThan(0);
      for (const key of Object.keys(totals) as Array<keyof typeof totals>) {
        totals[key] += counts[key];
      }
    }
    const summed = Object.values(totals);
    expect(new Set(summed).size).toBe(4);
    const grand = summed.reduce((sum, value) => sum + value, 0);
    expect(new Set(summed.map(value => Math.round((value / grand) * 100))).size).toBe(4);

    const pipeline = Array.from({ length: 30 }, (_, index) =>
      ledgerDay('Pipeline', HISTORY_DAYS - 30 + index, HISTORY_DAYS, NOW),
    );
    const weekday = [1, 2, 3, 4, 5].map(dow =>
      pipeline.filter((_, index) => {
        const date = new Date(NOW);
        date.setUTCDate(date.getUTCDate() - (29 - index));
        return date.getUTCDay() === dow;
      }),
    );
    const weekendDays = pipeline.filter((_, index) => {
      const date = new Date(NOW);
      date.setUTCDate(date.getUTCDate() - (29 - index));
      return date.getUTCDay() === 0 || date.getUTCDay() === 6;
    });
    const weekdayAverage =
      weekday.flat().reduce((sum, events) => sum + events.length, 0) / weekday.flat().length;
    const weekendAverage =
      weekendDays.reduce((sum, events) => sum + events.length, 0) / weekendDays.length;
    expect(weekendAverage).toBeLessThan(weekdayAverage);
  });

  test('reloads the same ids and clamps a wild trend for display', () => {
    expect(stableUuid('team:Sorted')).toBe(stableUuid('team:Sorted'));
    expect(stableUuid('team:Sorted')).not.toBe(stableUuid('team:Tilt Pay'));
    expect(displayedTrend(8.7)).toBe(0.4);
    expect(displayedTrend(-0.5)).toBe(-0.08);
    expect(displayedTrend(0.12)).toBe(0.12);
    expect(displayedTrend(null)).toBeNull();
  });
});
