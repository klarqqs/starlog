import { dailyVolume, hourActivity } from '@/stellog/demo-series';
import { ledgerExplorerUrl } from '@/stellog/ledger-link';

export type LiveSource = { id: string; name: string; volume: number };

export type LiveKind = 'visit' | 'payment' | 'api' | 'wallet';

export type LiveFeedItem = {
  id: string;
  kind: LiveKind;
  text: string;
  projectId: string;
  project: string;
  at: number;
  href: string;
  live: boolean;
};

export type LivePoint = { views: number; requests: number; events: number };

export type LiveSnapshot = {
  visitors: number;
  views: number;
  requestsPerMinute: number;
  events: number;
  series: LivePoint[];
  pages: Array<{ path: string; visitors: number }>;
  projects: Array<{ id: string; name: string; visitors: number }>;
  feed: LiveFeedItem[];
};

const PATHS = ['/', '/pricing', '/docs', '/accounts', '/blog'];
const CITIES: Array<[string, string]> = [
  ['Lagos', 'NG'],
  ['London', 'GB'],
  ['Berlin', 'DE'],
  ['New York', 'US'],
  ['Sao Paulo', 'BR'],
  ['Singapore', 'SG'],
  ['Nairobi', 'KE'],
  ['Paris', 'FR'],
];
const ROUTES = [
  'GET /payments/{id}',
  'GET /accounts/{id}',
  'GET /tx/{hash}',
  'POST /payments',
  'GET /health',
];
const HASHES = [
  'f17aa97566c6b7182396cc90343824fc3a872c983ba13709b4535a6be11c0c68',
  'db60222e8ff97653155653755c1c8647185265a18da1e6dad3d875eac7820a80',
  'ffb12cdb56d93109a2025c47849fa0e86c4099b5a81be7e23f12af1fdf453a10',
  '1007c430506b00a3853b920ff8536900383950300bb9d5136556b02931837226',
  '8c07c9f6fe54b24c2b0c3c193e3e72a669675245dae90a0099c139ccf1c3b370',
  '0a6edc580ca63df36ba9cd999ed8814ff5091be68bdf01419206175ef1d47120',
  'e9303dbbd8d4f4890685cb6fabfe6350c9e8941ca7d47359c0a4fa2221073c31',
  'b0520b10db86fb4a2a6d6628b7a0e78154fbfa16a3c3f436c4d8d44fea51be1a',
];

const MINUTES = 31;

/** Synthetic realtime for one instant. The same clock value always returns the same snapshot. */
export function liveSnapshot(projects: LiveSource[], now: number, projectId = ''): LiveSnapshot {
  const all = projects.filter(project => project.name !== 'Obba' && project.volume > 0);
  const sources = projectId ? all.filter(project => project.id === projectId) : all;
  if (sources.length === 0) return emptyLiveSnapshot();
  const total = all.reduce((sum, project) => sum + project.volume, 0) || 1;
  const minute = Math.floor(now / 60_000);
  const second = Math.floor(now / 1000) % 60;
  const hour = new Date(now).getHours();
  const activity = 0.62 + 0.38 * hourActivity(hour);
  const share = sources.reduce((sum, project) => sum + project.volume, 0) / total;
  const scale = share * activity;

  const series = Array.from({ length: MINUTES }, (_, index) => {
    const at = minute - (MINUTES - 1 - index);
    const full = minuteTotals(at, scale);
    const current = index === MINUTES - 1;
    if (!current) return full;
    const progress = Math.max(0.08, second / 60);
    return {
      views: atLeastOne(full.views * progress),
      requests: atLeastOne(full.requests * progress),
      events: atLeastOne(full.events * progress),
    };
  });

  const views = series.reduce((sum, point) => sum + point.views, 0);
  const events = series.reduce((sum, point) => sum + point.events, 0);
  const requestsPerMinute = series[MINUTES - 1]?.requests ?? 1;
  const mean = Math.max(4, Math.round(44 * scale));
  const wobble = (unit(`visitors:${Math.floor(now / 5000)}`) - 0.5) * 0.2;
  const low = Math.max(1, Math.round(mean * 0.9));
  const high = Math.max(low, Math.round(mean * 1.1));
  const visitors = clamp(Math.round(mean * (1 + wobble)), low, high);

  return {
    visitors,
    views: Math.max(views, 1),
    requestsPerMinute,
    events: Math.max(events, 1),
    series,
    pages: topPages(minute, visitors),
    projects: topProjects(sources, visitors),
    feed: feedFor(sources, now),
  };
}

export function liveAge(at: number, now: number) {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? '1 min ago' : `${minutes} min ago`;
}

/** Operator board: sample traffic stays, and stored project events are added on top. */
export function mixLive(sample: LiveSnapshot, real: LiveSnapshot | null | undefined): LiveSnapshot {
  if (
    !real ||
    real.visitors +
      real.views +
      real.events +
      real.requestsPerMinute +
      real.feed.length +
      real.series.reduce((sum, point) => sum + point.views + point.requests + point.events, 0) ===
      0
  ) {
    return sample;
  }
  return {
    visitors: sample.visitors + real.visitors,
    views: sample.views + real.views,
    requestsPerMinute: sample.requestsPerMinute + real.requestsPerMinute,
    events: sample.events + real.events,
    series: sample.series.map((point, index) => ({
      views: point.views + (real.series[index]?.views ?? 0),
      requests: point.requests + (real.series[index]?.requests ?? 0),
      events: point.events + (real.series[index]?.events ?? 0),
    })),
    pages: mergeVisitors(sample.pages, real.pages, item => item.path),
    projects: mergeVisitors(sample.projects, real.projects, item => item.id),
    feed: mixFeed(real.feed, sample.feed),
  };
}

export function projectVolume(name: string) {
  return name === 'Obba' ? 0 : dailyVolume(name);
}

function mixFeed(real: LiveFeedItem[], sample: LiveFeedItem[]) {
  const realIds = new Set(real.map(item => item.id));
  const ordered = [...real, ...sample.filter(item => !realIds.has(item.id))].sort((left, right) => right.at - left.at);
  const kept: LiveFeedItem[] = [];
  for (const item of ordered) {
    if (realIds.has(item.id) || kept.length < 7) kept.push(item);
  }
  return kept.sort((left, right) => right.at - left.at);
}

function mergeVisitors<T extends { visitors: number }>(sample: T[], real: T[], key: (item: T) => string) {
  const totals = new Map<string, T>();
  for (const item of [...sample, ...real]) {
    const id = key(item);
    const previous = totals.get(id);
    totals.set(id, previous ? { ...previous, visitors: previous.visitors + item.visitors } : { ...item });
  }
  const ranked = [...totals.values()].sort((left, right) => right.visitors - left.visitors);
  const realIds = new Set(real.map(key));
  const required = ranked.filter(item => realIds.has(key(item)) && item.visitors > 0);
  const filler = ranked.filter(item => !realIds.has(key(item))).slice(0, 5);
  return [...required, ...filler].sort((left, right) => right.visitors - left.visitors).slice(0, 8);
}

function emptyLiveSnapshot(): LiveSnapshot {
  return {
    visitors: 0,
    views: 0,
    requestsPerMinute: 0,
    events: 0,
    series: Array.from({ length: MINUTES }, () => ({ views: 0, requests: 0, events: 0 })),
    pages: [],
    projects: [],
    feed: [],
  };
}

function minuteTotals(minute: number, scale: number): LivePoint {
  const noise = 0.86 + unit(`minute:${minute}`) * 0.28;
  const requests = atLeastOne(72 * scale * noise);
  return {
    requests,
    views: atLeastOne(requests * 0.145),
    events: atLeastOne(requests * 0.027),
  };
}

function topPages(minute: number, visitors: number) {
  const weights = PATHS.map((path, index) => 0.7 + unit(`page:${minute}:${path}`) * (1.4 - index * 0.15));
  return allocate(visitors, weights)
    .map((count, index) => ({ path: PATHS[index] ?? '/', visitors: Math.max(count, 1) }))
    .sort((left, right) => right.visitors - left.visitors)
    .slice(0, 5);
}

function topProjects(sources: LiveSource[], visitors: number) {
  const ranked = [...sources].sort((left, right) => right.volume - left.volume).slice(0, 5);
  if (ranked.length === 0) return [];
  const weights = ranked.map(project => project.volume);
  return allocate(Math.max(visitors, ranked.length), weights).map((count, index) => ({
    id: ranked[index]?.id ?? '',
    name: ranked[index]?.name ?? '',
    visitors: Math.max(count, 1),
  }));
}

function feedFor(sources: LiveSource[], now: number): LiveFeedItem[] {
  if (sources.length === 0) return [];
  const slot = Math.floor(now / 8000);
  return Array.from({ length: 7 }, (_, index) => itemAt(sources, slot - index, now));
}

function itemAt(sources: LiveSource[], slot: number, now: number): LiveFeedItem {
  const project = pick(sources, unit(`feed-project:${slot}`));
  const roll = unit(`feed-kind:${slot}`);
  const kind: LiveKind = roll < 0.46 ? 'visit' : roll < 0.74 ? 'api' : roll < 0.92 ? 'payment' : 'wallet';
  const at = Math.min(now - 1000, slot * 8000 + Math.floor(unit(`feed-at:${slot}`) * 4000));
  if (kind === 'visit') {
    const city = CITIES[Math.floor(unit(`feed-city:${slot}`) * CITIES.length)] ?? CITIES[0];
    const path = PATHS[Math.floor(unit(`feed-path:${slot}`) * PATHS.length)] ?? '/';
    return row(slot, kind, `New visitor from ${city?.[0]}, ${city?.[1]} · ${project.name} · ${path}`, project, at);
  }
  if (kind === 'api') {
    const route = ROUTES[Math.floor(unit(`feed-route:${slot}`) * ROUTES.length)] ?? ROUTES[0];
    const status = unit(`feed-status:${slot}`) < 0.97 ? 200 : 500;
    const latency = 18 + Math.floor(unit(`feed-ms:${slot}`) * 90);
    return row(slot, kind, `${project.name} API · ${route} ${status} · ${latency} ms`, project, at);
  }
  if (kind === 'payment') {
    const asset = unit(`feed-asset:${slot}`) < 0.55 ? 'USDC' : unit(`feed-asset:${slot}`) < 0.8 ? 'EURC' : 'XLM';
    const whole = asset === 'XLM' ? 40 + Math.floor(unit(`feed-amt:${slot}`) * 1800) : 12 + Math.floor(unit(`feed-amt:${slot}`) * 640);
    let cents = 1 + Math.floor(unit(`feed-cents:${slot}`) * 98);
    if (cents % 10 === 0) cents += 3;
    const amount = `${whole.toLocaleString('en-US')}.${String(cents).padStart(2, '0')}`;
    const hash = HASHES[slot % HASHES.length] ?? HASHES[0];
    const href = ledgerExplorerUrl('mainnet', hash ?? '') ?? `/projects/${project.id}`;
    return {
      id: `live-${slot}`,
      kind,
      text: `Payment sent · ${project.name} · ${amount} ${asset}`,
      projectId: project.id,
      project: project.name,
      at,
      href,
      live: false,
    };
  }
  return row(slot, kind, `Wallet created · ${project.name}`, project, at);
}

function row(slot: number, kind: LiveKind, text: string, project: LiveSource, at: number): LiveFeedItem {
  return {
    id: `live-${slot}`,
    kind,
    text,
    projectId: project.id,
    project: project.name,
    at,
    href: `/projects/${project.id}`,
    live: false,
  };
}

function pick(sources: LiveSource[], roll: number) {
  const total = sources.reduce((sum, project) => sum + project.volume, 0) || 1;
  let cursor = roll * total;
  for (const project of sources) {
    cursor -= project.volume;
    if (cursor <= 0) return project;
  }
  return sources[0]!;
}

function allocate(total: number, weights: number[]) {
  const safe = Math.max(0, Math.round(total));
  const sum = weights.reduce((left, right) => left + right, 0) || 1;
  const raw = weights.map(weight => (safe * weight) / sum);
  const counts = raw.map(value => Math.floor(value));
  let left = safe - counts.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((leftItem, rightItem) => rightItem.frac - leftItem.frac);
  for (const item of order) {
    if (left <= 0) break;
    counts[item.index] += 1;
    left -= 1;
  }
  return counts;
}

function atLeastOne(value: number) {
  return Math.max(1, Math.round(value));
}

function clamp(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

function unit(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  state = (state + 0x6d2b79f5) | 0;
  let next = Math.imul(state ^ (state >>> 15), 1 | state);
  next = (next + Math.imul(next ^ (next >>> 7), 61 | next)) ^ next;
  return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
}
