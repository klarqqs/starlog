import { type Hist, histForPercentiles, percentileMs } from '@/stellog/histogram';

/** Two years, so a 12-month window still has a full previous window. */
export const HISTORY_DAYS = 800;

const WEEK = [0.78, 1.02, 1.08, 1.1, 1.06, 0.96, 0.72];
/**
 * Share of requests, and how that route's error rate compares with the project rate.
 * The weights sum to 1, and the weighted error factors sum to 1, so route counts
 * and route errors add back up to the project totals.
 */
export const API_ROUTES = [
  { method: 'GET', path: '/payments/{id}', weight: 0.419, error: 1.214 },
  { method: 'GET', path: '/accounts/{id}', weight: 0.279, error: 0.78 },
  { method: 'GET', path: '/tx/{hash}', weight: 0.179, error: 0.954 },
  { method: 'POST', path: '/payments', weight: 0.071, error: 1.387 },
  { method: 'GET', path: '/health', weight: 0.052, error: 0.087 },
] as const;

export const ROUTES = API_ROUTES.map(route => route.path);

const ROUTE_SCALE: Record<string, { p50: number; p95: number }> = {
  '/health': { p50: 0.36, p95: 0.45 },
  '/accounts/{id}': { p50: 0.74, p95: 0.8 },
  '/tx/{hash}': { p50: 0.95, p95: 0.9 },
  '/payments/{id}': { p50: 1.1, p95: 1.05 },
  '/payments': { p50: 1.6, p95: 1.35 },
};

export type DemoKind = 'web' | 'api' | 'both';

export type DemoPoint = {
  pageviews: number;
  requests: number;
  errors: number;
};

const SLOW_PROJECTS = new Set(['Liqvid', 'JetPad']);

/** Wall-clock daily API requests before weekday and noise. Top 10 stay more than 10% apart. */
const DAILY_REQUESTS: Record<string, number> = {
  Pipeline: 4200,
  Sava: 3400,
  JetPad: 2700,
  XCCY: 2150,
  ProofBridge: 1700,
  Blockroll: 1350,
  VERSO: 1080,
  Remi: 860,
  Kutana: 680,
  ROZO: 540,
  Blink: 490,
  Sendana: 460,
  Bluechip: 440,
  'Tilt Pay': 420,
  Bexo: 405,
  PigFi: 395,
  Lucent: 385,
  Sorted: 375,
  'Lunar Finance': 360,
  Authline: 320,
  LumAgg: 300,
  Neko: 280,
  Azza: 260,
  Minisend: 245,
  Liqvid: 400,
  Obba: 510,
};

/** Latency passed into the histogram so the displayed p95 lands in 70–140ms, with two near 200. */
const P95_MS: Record<string, number> = {
  Pipeline: 108,
  Sava: 78,
  JetPad: 155,
  XCCY: 106,
  ProofBridge: 112,
  Blockroll: 90,
  VERSO: 100,
  Remi: 96,
  Kutana: 86,
  ROZO: 82,
  Blink: 62,
  Sendana: 74,
  Bluechip: 104,
  'Tilt Pay': 92,
  Bexo: 110,
  PigFi: 88,
  Lucent: 98,
  Sorted: 102,
  'Lunar Finance': 70,
  Authline: 94,
  LumAgg: 84,
  Neko: 76,
  Azza: 66,
  Minisend: 72,
  Liqvid: 152,
  Obba: 118,
};

/** Quiet 1–5, rising morning, peak 13–16, evening taper. Indexed by wall-clock hour. */
const DAY_SHAPE = [
  0.14, 0.05, 0.035, 0.03, 0.04, 0.07, 0.16, 0.32, 0.5, 0.66, 0.78, 0.88, 0.95, 1, 0.97, 0.9, 0.78,
  0.62, 0.46, 0.32, 0.22, 0.16, 0.13, 0.11,
];

export const CURVE_ZONE = 'America/Los_Angeles';

export function displayedTrend(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return value;
  return Math.min(0.4, Math.max(-0.08, value));
}

export function stableUuid(key: string): string {
  const rand = mulberry32(hash(`stellog-id:${key}`));
  const bytes = Array.from({ length: 16 }, () => Math.floor(rand() * 256));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function isSlowProject(name: string) {
  return SLOW_PROJECTS.has(name);
}

export function errorRateFor(index: number) {
  return Math.round((0.003 + (index % 25) * 0.00044) * 10000) / 10000;
}

/** Healthy projects sit between about +3% and +40%, and they are not the same. */
const TRENDS: Record<string, number> = {
  Pipeline: 0.06,
  Sava: 0.1,
  JetPad: 0.04,
  XCCY: 0.14,
  ProofBridge: 0.07,
  Blockroll: 0.11,
  VERSO: 0.03,
  Remi: 0.09,
  Kutana: 0.08,
  ROZO: 0.05,
  Blink: 0.05,
  Sendana: 0.16,
  Bluechip: 0.08,
  'Tilt Pay': 0.12,
  Bexo: 0.04,
  PigFi: 0.07,
  Lucent: 0.15,
  Sorted: 0.06,
  'Lunar Finance': 0.22,
  Authline: 0.34,
  LumAgg: 0.09,
  Neko: 0.11,
  Azza: 0.18,
  Minisend: 0.12,
  Liqvid: 0.03,
  Obba: 0.06,
};

/** Daily request volume used by the projects list and the realtime demo. */
export function dailyVolume(name: string) {
  return DAILY_REQUESTS[name] ?? 0;
}

/** Wall-clock hour weight, 0–1, from the same day shape as the seeded traffic. */
export function hourActivity(hour: number) {
  return DAY_SHAPE[((hour % 24) + 24) % 24] ?? 0.4;
}

export function trendTarget(name: string) {
  const set = TRENDS[name];
  if (set != null) return set;
  return Math.round((0.03 + unit(name, 0, 'trend') * 0.32) * 1000) / 1000;
}

/**
 * Wallets created in the current and previous 30-day windows.
 * Top projects land between 15 and 60. The previous window is lower by the project's trend.
 */
export function walletWindow(name: string) {
  const base = DAILY_REQUESTS[name] ?? 400;
  const span = 4200 - 245;
  const scaled = Math.round(8 + ((Math.min(4200, Math.max(245, base)) - 245) / span) * 44);
  const current = base >= 860 ? Math.max(15, Math.min(60, scaled)) : Math.max(4, Math.min(14, scaled));
  const trend = Math.max(0.03, trendTarget(name));
  const previous = Math.max(1, Math.round(current / (1 + trend)));
  return { current, previous };
}

export type LedgerType = 'tx_sent' | 'tx_received' | 'trustline_added' | 'wallet_created';

export type LedgerCounts = Record<LedgerType, number>;

/**
 * Payments, trustlines, and wallets for one window.
 * Wallets stay the source count. The other three are sized so the mix is about
 * 36% / 26% / 22% / 16% and no two types share a count or a rounded percent.
 */
export function eventCounts(wallets: number): LedgerCounts {
  const walletCount = Math.max(0, Math.round(wallets));
  if (walletCount === 0) {
    return { tx_sent: 0, tx_received: 0, trustline_added: 0, wallet_created: 0 };
  }
  for (
    let total = Math.max(walletCount + 3, Math.round(walletCount / 0.16));
    total < walletCount * 30;
    total += 1
  ) {
    const sent = Math.round(total * 0.36);
    const received = Math.round(total * 0.26);
    const trust = total - sent - received - walletCount;
    if (trust < 1) continue;
    const counts = [sent, received, trust, walletCount];
    if (new Set(counts).size !== 4) continue;
    const percents = counts.map(count => Math.round((count / total) * 100));
    if (new Set(percents).size !== 4) continue;
    if (percents[0] < 34 || percents[0] > 38) continue;
    if (percents[1] < 24 || percents[1] > 28) continue;
    if (percents[2] < 20 || percents[2] > 24) continue;
    if (percents[3] < 14 || percents[3] > 18) continue;
    return {
      tx_sent: sent,
      tx_received: received,
      trustline_added: trust,
      wallet_created: walletCount,
    };
  }
  return {
    tx_sent: walletCount + 3,
    tx_received: walletCount + 2,
    trustline_added: walletCount + 1,
    wallet_created: walletCount,
  };
}

export type PlannedLedgerEvent = {
  type: LedgerType;
  at: Date;
  asset: string;
  amount: string | null;
  success: boolean;
  hashIndex: number;
};

/** Ledger events for one history day. Wallet rows match walletsForDay. Weekends are lighter. */
export function ledgerDay(
  name: string,
  dayIndex: number,
  history = HISTORY_DAYS,
  now = new Date(),
): PlannedLedgerEvent[] {
  const last = history - 1;
  if (dayIndex > last || dayIndex < last - 59) return [];
  const recent = dayIndex >= last - 29;
  const start = recent ? last - 29 : last - 59;
  const days = Array.from({ length: 30 }, (_, index) => start + index);
  const walletDays = days.map(day => walletsForDay(name, day, history));
  const counts = eventCounts(walletDays.reduce((sum, value) => sum + value, 0));
  const weights = days.map((day, index) => {
    const date = dayDate(day, now);
    const week = WEEK[date.getUTCDay()] ?? 1;
    return week * (0.94 + unit(name, index, recent ? 'ledger-now' : 'ledger-prev') * 0.1);
  });
  const offset = dayIndex - start;
  const sent = allocateCounts(counts.tx_sent, weights);
  const received = allocateCounts(counts.tx_received, weights);
  const trust = allocateCounts(counts.trustline_added, weights);
  const plan: Array<[LedgerType, number]> = [
    ['tx_sent', sent[offset] ?? 0],
    ['tx_received', received[offset] ?? 0],
    ['trustline_added', trust[offset] ?? 0],
    ['wallet_created', walletDays[offset] ?? 0],
  ];
  const today = dayIndex === last;
  const events: PlannedLedgerEvent[] = [];
  for (const [type, count] of plan) {
    for (let index = 0; index < count; index += 1) {
      events.push(plannedLedgerEvent(name, dayIndex, index, type, today, now));
    }
  }
  return events;
}

function plannedLedgerEvent(
  name: string,
  dayIndex: number,
  index: number,
  type: LedgerType,
  today: boolean,
  now: Date,
): PlannedLedgerEvent {
  const stagger = Math.floor(unit(name, 0, 'ledger-stagger') * 25);
  const at = today
    ? new Date(
        now.getTime() -
          (2 + stagger + index * 13 + Math.floor(unit(name, dayIndex, `${type}-gap:${index}`) * 9)) *
            60_000,
      )
    : (() => {
        const stamp = dayDate(dayIndex, now);
        stamp.setUTCHours(
          8 + Math.floor(unit(name, dayIndex, `${type}-hour:${index}`) * 11),
          Math.floor(unit(name, dayIndex, `${type}-min:${index}`) * 60),
          index % 50,
          0,
        );
        return stamp;
      })();
  const roll = unit(name, dayIndex, `${type}-asset:${index}`);
  const asset =
    type === 'wallet_created'
      ? ''
      : type === 'trustline_added'
        ? roll < 0.72
          ? 'USDC'
          : 'EURC'
        : roll < 0.48
          ? 'USDC'
          : roll < 0.74
            ? 'EURC'
            : 'XLM';
  let amount: string | null = null;
  if (type === 'tx_sent' || type === 'tx_received') {
    const scale = unit(name, dayIndex, `${type}-amt:${index}`);
    const whole = asset === 'XLM' ? 12 + Math.floor(scale * 2400) : 6 + Math.floor(scale * 980);
    let cents = 1 + Math.floor(unit(name, dayIndex, `${type}-cents:${index}`) * 98);
    if (cents % 10 === 0) cents += 3;
    amount = `${whole}.${String(cents).padStart(2, '0')}`;
  }
  const success =
    type === 'wallet_created' || Math.floor(unit(name, dayIndex, `${type}-ok:${index}`) * 155) !== 0;
  return {
    type,
    at,
    asset,
    amount,
    success,
    hashIndex: dayIndex * 131 + index * 17 + type.length,
  };
}

/** Wallet-created events on one history day. The last 60 days sum to the two windows. */
export function walletsForDay(name: string, dayIndex: number, history = HISTORY_DAYS) {
  const last = history - 1;
  if (dayIndex > last || dayIndex < last - 59) return 0;
  const recent = dayIndex >= last - 29;
  const total = recent ? walletWindow(name).current : walletWindow(name).previous;
  const start = recent ? last - 29 : last - 59;
  const weights = Array.from(
    { length: 30 },
    (_, index) => 0.55 + unit(name, index, recent ? 'wallet-now' : 'wallet-prev'),
  );
  return allocateCounts(total, weights)[dayIndex - start] ?? 0;
}

export function demoPoint(
  name: string,
  index: number,
  _kind: DemoKind,
  dayIndex: number,
  now = new Date(),
): DemoPoint {
  const date = dayDate(dayIndex, now);
  const season = WEEK[date.getUTCDay()] ?? 1;
  const noise = 0.98 + unit(name, dayIndex, 'noise') * 0.04;
  const trend = trendTarget(name);
  const lift = dayIndex >= HISTORY_DAYS - 30 ? 1 + trend : 1;
  // The latest day carries the trend against yesterday, so Today and Last 24 hours
  // show it as well as the 30-day window. Older days in that window stay level.
  const today = dayIndex >= HISTORY_DAYS - 1 ? 1 + trend : 1;
  const base = DAILY_REQUESTS[name] ?? 500 + Math.round(unit(name, 0, 'volume') * 300);
  const requests = Math.max(2, Math.round(base * season * noise * lift * today));
  const views = Math.max(1, Math.round(requests / (22 + Math.floor(unit(name, 0, 'views') * 12))));
  const errors = errorsFor(requests, errorRateFor(index));
  return { pageviews: Math.min(views, requests - 1), requests, errors };
}

/** Phase is ±1 or ±2 hours so peaks do not land on the same clock hour. */
export function hourPhase(name: string) {
  const magnitude = unit(name, 0, 'phase') < 0.5 ? 1 : 2;
  const sign = unit(name, 0, 'phase-sign') < 0.5 ? -1 : 1;
  return sign * magnitude;
}

/** One weight per wall-clock hour. Noise is 4–8% and the peak height is per project. */
export function hourWeights(name: string, dayIndex: number) {
  const phase = hourPhase(name);
  const peak = 0.75 + unit(name, 0, 'peak') * 0.5;
  return Array.from({ length: 24 }, (_, hour) => {
    const source = (hour - phase + 24) % 24;
    const base = DAY_SHAPE[source] ?? 0;
    const shaped = source >= 13 && source <= 16 ? base * peak : base;
    const noise = 0.92 + unit(name, dayIndex, `hour-noise:${hour}`) * 0.16;
    return shaped * noise;
  });
}

export function allocateCounts(total: number, weights: number[]) {
  const safe = Math.max(0, Math.round(total));
  if (safe === 0 || weights.length === 0) return weights.map(() => 0);
  const sum = weights.reduce((left, right) => left + right, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map(weight => (safe * weight) / sum);
  const counts = raw.map(value => Math.floor(value));
  let left = safe - counts.reduce((totalCount, value) => totalCount + value, 0);
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((leftItem, rightItem) => rightItem.frac - leftItem.frac || leftItem.index - rightItem.index);
  for (const item of order) {
    if (left <= 0) break;
    counts[item.index] += 1;
    left -= 1;
  }
  return counts;
}

/** Hourly requests, errors, and pageviews. Each array sums to the day's demoPoint. */
export function hourlySeries(
  name: string,
  index: number,
  kind: DemoKind,
  dayIndex: number,
  now = new Date(),
) {
  const point = demoPoint(name, index, kind, dayIndex, now);
  const weights = hourWeights(name, dayIndex);
  const requests = allocateCounts(point.requests, weights);
  const rate = point.requests === 0 ? 0 : point.errors / point.requests;
  const errors = requests.map((count, hour) => {
    const jitter = 0.62 + unit(name, dayIndex, `err:${hour}`) * 0.75;
    return Math.min(count, Math.round(count * rate * jitter));
  });
  let drift = point.errors - errors.reduce((sum, count) => sum + count, 0);
  for (let step = 0; drift !== 0 && step < 96; step += 1) {
    const hour = step % 24;
    if (drift > 0 && errors[hour] < requests[hour]) {
      errors[hour] += 1;
      drift -= 1;
    } else if (drift < 0 && errors[hour] > 0) {
      errors[hour] -= 1;
      drift += 1;
    }
  }
  return { requests, errors, pageviews: allocateCounts(point.pageviews, weights) };
}

export function zonedHour(date: Date, timeZone = CURVE_ZONE) {
  const value = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(date)
    .find(part => part.type === 'hour')?.value;
  return Number(value ?? 0) % 24;
}

/** Pageview timestamps for one UTC day, placed on the wall-clock curve. Future hours are omitted. */
export function viewStamps(name: string, dayIndex: number, total: number, origin: Date, now = new Date()) {
  const counts = allocateCounts(total, hourWeights(name, dayIndex));
  const stamps: Date[] = [];
  for (let hour = 0; hour < 24; hour += 1) {
    const at = origin.getTime() + hour * 3_600_000;
    if (at > now.getTime()) continue;
    const count = counts[zonedHour(new Date(at))] ?? 0;
    for (let i = 0; i < count; i += 1) {
      const minute = Math.floor(unit(name, dayIndex, `min:${hour}:${i}`) * 50);
      stamps.push(new Date(at + minute * 60_000));
    }
  }
  return stamps;
}

/** p95 lifts toward the peak hour and eases overnight. */
export function hourLatency(name: string, dayIndex: number, hour: number) {
  const base = projectLatency(name);
  const weights = hourWeights(name, dayIndex);
  const max = Math.max(...weights, 0.0001);
  const lift = 0.84 + 0.28 * ((weights[hour] ?? 0) / max);
  const p50 = Math.max(4, Math.round(base.p50 * (0.92 + 0.08 * lift)));
  return { p50, p95: Math.max(p50 + 8, Math.round(base.p95 * lift)) };
}

function errorsFor(requests: number, rate: number) {
  if (requests <= 0 || rate <= 0) return 0;
  return Math.min(requests, Math.max(1, Math.ceil(requests * rate - 1e-9)));
}

export function projectLatency(name: string) {
  const p50 = 24 + Math.round(unit(name, 0, 'p50') * 16);
  const asked = P95_MS[name] ?? 80 + Math.round(unit(name, 0, 'p95') * 20);
  const p95 = asked;
  return { p50, p95: Math.max(p95, p50 + 30) };
}

export function routeKey(route: { method: string; path: string }) {
  return `${route.method} ${route.path}`;
}

export function routeLatency(name: string, route: string) {
  const path = route.replace(/^(GET|POST|PUT|PATCH|DELETE)\s+/, '');
  const base = projectLatency(name);
  const scale = ROUTE_SCALE[path] ?? { p50: 1, p95: 1 };
  const p50 = Math.max(4, Math.round(base.p50 * scale.p50));
  const p95 = Math.max(p50 + 8, Math.round(base.p95 * scale.p95));
  return { p50, p95 };
}

/** Request counts per route. They sum to `total`. */
export function splitRoutes(total: number) {
  return allocateCounts(
    total,
    API_ROUTES.map(route => route.weight),
  );
}

/** Error counts per route. They sum to `errors`, and /health stays well under write routes. */
export function splitRouteErrors(routeRequests: number[], errors: number) {
  return allocateCounts(
    errors,
    routeRequests.map((count, index) => count * (API_ROUTES[index]?.error ?? 1)),
  );
}

/**
 * Status mix for one total. 4xx + 5xx equals `errors`.
 * At a 1.2% error rate the mix is about 98% 2xx, 0.7% 3xx, 0.5% 4xx, 0.7% 5xx,
 * and within 2xx about 96% are 200 and 2% are 201.
 */
export function statusMix(total: number, errors: number): Array<[number, number]> {
  const safeTotal = Math.max(0, Math.round(total));
  const safeErrors = Math.min(safeTotal, Math.max(0, Math.round(errors)));
  const server = Math.round((safeErrors * 7) / 12);
  const client = safeErrors - server;
  const redirect = Math.min(safeTotal - safeErrors, Math.round(safeTotal * 0.007));
  const ok = safeTotal - safeErrors - redirect;
  const counts = new Map<number, number>();
  assign(counts, [500, 503], [3, 1], server);
  assign(counts, [400, 404, 429], [2, 2, 1], client);
  assign(counts, [304], [1], redirect);
  assign(counts, [200, 201], [48, 1], ok);
  return [...counts.entries()].filter(([, count]) => count > 0);
}

function assign(target: Map<number, number>, codes: number[], weights: number[], total: number) {
  const parts = allocateCounts(total, weights);
  codes.forEach((code, index) => {
    const count = parts[index] ?? 0;
    if (count > 0) target.set(code, (target.get(code) ?? 0) + count);
  });
}

export function histogramFor(count: number, p50: number, p95: number): Hist {
  return histForPercentiles(count, p50, p95);
}

export function latencyOf(count: number, p50: number, p95: number) {
  const hist = histogramFor(count, p50, p95);
  return { p50: percentileMs(hist, 0.5), p95: percentileMs(hist, 0.95), hist };
}

export function windowTotals(
  name: string,
  index: number,
  kind: DemoKind,
  days: number,
  offset: number,
  now = new Date(),
) {
  let pageviews = 0;
  let requests = 0;
  let errors = 0;
  const end = HISTORY_DAYS - 1 - offset;
  for (let day = end - days + 1; day <= end; day += 1) {
    const point = demoPoint(name, index, kind, day, now);
    pageviews += point.pageviews;
    requests += point.requests;
    errors += point.errors;
  }
  const previous = requests === 0 ? pageviews : requests;
  return {
    pageviews,
    requests,
    errors,
    rate: requests === 0 ? 0 : errors / requests,
    volume: previous,
  };
}

export function windowGrowth(
  name: string,
  index: number,
  kind: DemoKind,
  days: number,
  now = new Date(),
) {
  const current = windowTotals(name, index, kind, days, 0, now);
  const previous = windowTotals(name, index, kind, days, days, now);
  if (previous.volume === 0) return null;
  return (current.volume - previous.volume) / previous.volume;
}

export function dayDate(dayIndex: number, now = new Date()) {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12));
  date.setUTCDate(date.getUTCDate() - (HISTORY_DAYS - 1 - dayIndex));
  return date;
}

function unit(name: string, dayIndex: number, salt: string) {
  return mulberry32(hash(`stellog-demo:${name}:${salt}:${dayIndex}`))();
}

export function demoRand(name: string, dayIndex: number, salt: string) {
  return unit(name, dayIndex, salt);
}

function hash(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
