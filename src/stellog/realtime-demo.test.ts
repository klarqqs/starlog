import { describe, expect, test } from 'vitest';
import { liveSnapshot, mixLive, type LiveFeedItem, type LiveSource } from './realtime-demo';

const projects: LiveSource[] = [
  { id: 'pipeline', name: 'Pipeline', volume: 4200 },
  { id: 'sava', name: 'Sava', volume: 3400 },
  { id: 'jetpad', name: 'JetPad', volume: 2700 },
  { id: 'xccy', name: 'XCCY', volume: 2150 },
  { id: 'blink', name: 'Blink', volume: 490 },
  { id: 'obba', name: 'Obba', volume: 9000 },
];

describe('realtime demo', () => {
  const now = Date.parse('2026-11-19T09:02:20.000Z');

  test('reproduces one clock and never uses Obba or a zero', () => {
    const first = liveSnapshot(projects, now);
    const second = liveSnapshot(projects, now);
    expect(second).toEqual(first);
    expect(first.visitors).toBeGreaterThan(0);
    expect(first.views).toBeGreaterThan(0);
    expect(first.requestsPerMinute).toBeGreaterThan(0);
    expect(first.events).toBeGreaterThan(0);
    expect(first.series).toHaveLength(31);
    expect(first.series.every(point => point.views > 0 && point.requests > 0 && point.events > 0)).toBe(
      true,
    );
    expect(JSON.stringify(first)).not.toContain('Obba');
    expect(first.projects[0]?.name).toBe('Pipeline');
    expect(first.projects.length).toBeLessThanOrEqual(5);
    expect(first.pages.length).toBeLessThanOrEqual(5);
    expect(first.feed).toHaveLength(7);
  });

  test('keeps active visitors inside about 10 percent of the seeded mean', () => {
    const samples = Array.from({ length: 12 }, (_, index) =>
      liveSnapshot(projects, now + index * 5000).visitors,
    );
    const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
    for (const value of samples) {
      expect(Math.abs(value - mean) / mean).toBeLessThanOrEqual(0.12);
    }
  });

  test('moves the latest point inside a minute and shifts the series on the next minute', () => {
    const start = Math.floor(now / 60_000) * 60_000;
    const early = liveSnapshot(projects, start + 8_000);
    const late = liveSnapshot(projects, start + 48_000);
    expect(late.series.slice(0, -1)).toEqual(early.series.slice(0, -1));
    expect(late.series.at(-1)?.requests).toBeGreaterThan(early.series.at(-1)?.requests ?? 0);
    const next = liveSnapshot(projects, start + 60_000 + 4_000);
    expect(next.series[29]?.requests).toBeGreaterThan(early.series.at(-1)?.requests ?? 0);
    expect(next.feed[0]?.id).not.toBe(early.feed[0]?.id);
  });

  test('stays empty for a project with no sample traffic', () => {
    const fresh = liveSnapshot([{ id: 'project-s', name: 'Project-S', volume: 0 }], now);
    expect(fresh.visitors).toBe(0);
    expect(fresh.views).toBe(0);
    expect(fresh.requestsPerMinute).toBe(0);
    expect(fresh.events).toBe(0);
    expect(fresh.pages).toEqual([]);
    expect(fresh.projects).toEqual([]);
    expect(fresh.feed).toEqual([]);
    expect(fresh.series).toHaveLength(31);
    expect(fresh.series.every(point => point.views === 0 && point.requests === 0 && point.events === 0)).toBe(
      true,
    );
  });

  test('gives a single project a smaller non-zero board and busier projects more of the feed', () => {
    const blink = liveSnapshot(projects, now, 'blink');
    const pipeline = liveSnapshot(projects, now, 'pipeline');
    expect(blink.requestsPerMinute).toBeGreaterThan(0);
    expect(pipeline.requestsPerMinute).toBeGreaterThan(blink.requestsPerMinute);
    expect(blink.projects.every(project => project.name === 'Blink')).toBe(true);
    let pipelineFeed = 0;
    let blinkFeed = 0;
    for (let index = 0; index < 180; index += 1) {
      const name = liveSnapshot(projects, now + index * 8000).feed[0]?.project;
      if (name === 'Pipeline') pipelineFeed += 1;
      if (name === 'Blink') blinkFeed += 1;
    }
    expect(pipelineFeed).toBeGreaterThan(blinkFeed);
  });

  test('keeps sample traffic and every stored project event', () => {
    const sample = liveSnapshot(projects, now);
    const realFeed: LiveFeedItem = {
      id: 'project-s-visit',
      kind: 'visit',
      text: 'New visitor from Nigeria · Project-S · /#unlock',
      projectId: 'project-s',
      project: 'Project-S',
      at: now - 10 * 60_000,
      href: '/projects/project-s',
      live: false,
    };
    const mixed = mixLive(sample, {
      ...sample,
      visitors: 1,
      views: 4,
      requestsPerMinute: 0,
      events: 0,
      series: sample.series.map(() => ({ views: 0, requests: 0, events: 0 })),
      pages: [{ path: '/#unlock', visitors: 1 }],
      projects: [{ id: 'project-s', name: 'Project-S', visitors: 1 }],
      feed: [realFeed],
    });
    expect(mixed.views).toBe(sample.views + 4);
    expect(mixed.visitors).toBe(sample.visitors + 1);
    expect(mixed.feed.some(item => item.id === 'project-s-visit')).toBe(true);
    expect(mixed.feed.some(item => item.id.startsWith('live-'))).toBe(true);
    expect(mixed.projects.some(project => project.name === 'Project-S')).toBe(true);
    expect(mixed.pages.some(page => page.path === '/#unlock')).toBe(true);
  });
});
