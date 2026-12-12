/**
 * Synthetic Stellog demo.
 *
 * Writes credentials to .env.demo (gitignored) and does not print passwords.
 * API history is posted to the running collector. Web history is inserted.
 *
 *   DATABASE_URL=postgres://... DEMO_BASE_URL=http://127.0.0.1:3000 \
 *     ./node_modules/.bin/tsx scripts/seed-demo.ts --reset
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { hasDefaultPassword, hashPassword } from '../src/lib/password';
import prisma from '../src/lib/prisma';
import {
  dayDate,
  demoPoint,
  demoRand,
  errorRateFor,
  histogramFor,
  HISTORY_DAYS,
  API_ROUTES,
  hourLatency,
  hourlySeries,
  routeKey,
  routeLatency,
  splitRouteErrors,
  splitRoutes,
  stableUuid,
  statusMix,
  viewStamps,
  ledgerDay,
  zonedHour,
} from '../src/stellog/demo-series';
import { generateIngestToken } from '../src/stellog/ingest-key';
import { createOperatorKey } from '../src/stellog/operator-key';
import { DEMO_PROJECTS, propertyCreatedAt } from './demo-projects';
import mainnetHashes from './stellar-mainnet-hashes.json';

const DAYS = HISTORY_DAYS;
const base = (process.env.DEMO_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const reset = process.argv.includes('--reset');
const merge = process.argv.includes('--merge');
const credentialsFile = '.env.demo';
const DEMO_MARKER = 'demo-';
const TENANT_USERNAME = 'demo-tenant@stellog.demo';
const OTHER_USERNAME = 'demo-other@stellog.demo';
const HOLDER_USERNAME = 'demo-holder';
const OPERATOR_USERNAME = 'scf-operator-045';

/** Real Stellar products. The traffic is synthetic; the names and domains are the public ones. */

type Kind = 'web' | 'api' | 'both';

type ProjectPlan = {
  index: number;
  name: string;
  domain: string;
  kind: Kind;
  owner: 'tenant' | 'other' | 'holder';
};

const plans: ProjectPlan[] = DEMO_PROJECTS.flatMap((project, index) => {
  if (project.name === 'Obba') return [];
  const owner = index < 2 ? 'tenant' : index === 2 ? 'other' : 'holder';
  return [{ index, name: project.name, domain: project.domain, kind: 'both' as const, owner }];
});

function dayStart(day: number) {
  return dayDate(day);
}

type MetricInsert = ReturnType<typeof metricRow>;

const HIST_FIELDS = [
  'h5',
  'h10',
  'h25',
  'h50',
  'h100',
  'h250',
  'h500',
  'h1000',
  'h2500',
  'h5000',
  'h10000',
  'hInf',
] as const;

function metricRow(
  websiteId: string,
  serviceName: string,
  route: string,
  status: number,
  when: Date,
  count: number,
  latency: { p50: number; p95: number },
) {
  const typical = (latency.p50 + latency.p95) / 2;
  return {
    websiteId,
    bucketStart: when,
    serviceName: serviceName.slice(0, 255),
    route,
    statusCode: status,
    requestCount: count,
    latencySumMs: count * typical,
    latencyCount: count,
    ...histogramFor(count, latency.p50, latency.p95),
  };
}

function accumulate(rows: MetricInsert[], bucketStart: Date) {
  const grouped = new Map<string, MetricInsert>();
  for (const row of rows) {
    const key = `${row.route}|${row.statusCode}`;
    const found = grouped.get(key);
    if (!found) {
      grouped.set(key, { ...row, bucketStart });
      continue;
    }
    found.requestCount += row.requestCount;
    found.latencySumMs += row.latencySumMs;
    found.latencyCount += row.latencyCount;
    for (const field of HIST_FIELDS) found[field] += row[field];
  }
  return [...grouped.values()];
}

function emitRows(
  websiteId: string,
  serviceName: string,
  when: Date,
  requests: number,
  errors: number,
  latencyFor: (path: string) => { p50: number; p95: number },
) {
  const counts = splitRoutes(requests);
  const routeErrors = splitRouteErrors(counts, errors);
  const rows: MetricInsert[] = [];
  API_ROUTES.forEach((route, index) => {
    const total = counts[index] ?? 0;
    if (total <= 0) return;
    const routeError = Math.min(total, routeErrors[index] ?? 0);
    const latency = latencyFor(route.path);
    for (const [status, count] of statusMix(total, routeError)) {
      rows.push(metricRow(websiteId, serviceName, routeKey(route), status, when, count, latency));
    }
  });
  return rows;
}

async function insertApiHistory(plan: ProjectPlan, websiteId: string, serviceName: string) {
  const days = [];
  const hours = [];
  const rate = errorRateFor(plan.index);
  const now = new Date();
  for (let day = 0; day < DAYS; day += 1) {
    const series = hourlySeries(plan.name, plan.index, plan.kind, day, now);
    const when = dayStart(day);
    when.setUTCHours(0, 0, 0, 0);
    const keptRequests = Array.from({ length: 24 }, (_, hour) => {
      const at = new Date(when.getTime() + hour * 3_600_000);
      if (at.getTime() > now.getTime()) return 0;
      return series.requests[zonedHour(at)] ?? 0;
    });
    const keptErrors = Array.from({ length: 24 }, (_, hour) => {
      const at = new Date(when.getTime() + hour * 3_600_000);
      if (at.getTime() > now.getTime()) return 0;
      return Math.min(keptRequests[hour] ?? 0, series.errors[zonedHour(at)] ?? 0);
    });
    const dayRequests = keptRequests.reduce((sum, count) => sum + count, 0);
    const dayErrors = keptErrors.reduce((sum, count) => sum + count, 0);
    if (dayRequests <= 0) continue;
    if (day < DAYS - 3) {
      days.push(
        ...emitRows(websiteId, serviceName, when, dayRequests, dayErrors, path =>
          routeLatency(plan.name, path),
        ),
      );
      continue;
    }
    const hourRows: MetricInsert[] = [];
    for (let hour = 0; hour < 24; hour += 1) {
      const hourTotal = keptRequests[hour] ?? 0;
      if (hourTotal <= 0) continue;
      const at = new Date(when.getTime() + hour * 3_600_000);
      const hourErrors = keptErrors[hour] ?? 0;
      const shaped = hourLatency(plan.name, day, zonedHour(at));
      hourRows.push(
        ...emitRows(websiteId, serviceName, at, hourTotal, hourErrors, path => {
          const scaled = routeLatency(plan.name, path);
          return {
            p50: Math.max(4, Math.round((shaped.p50 + scaled.p50) / 2)),
            p95: Math.max(12, Math.round((shaped.p95 + scaled.p95) / 2)),
          };
        }),
      );
    }
    hours.push(...hourRows);
    days.push(...accumulate(hourRows, when));
  }
  for (let offset = 0; offset < days.length; offset += 2000) {
    await prisma.client.apiMetricDay.createMany({ data: days.slice(offset, offset + 2000) });
  }
  for (let offset = 0; offset < hours.length; offset += 2000) {
    await prisma.client.apiMetricHour.createMany({ data: hours.slice(offset, offset + 2000) });
  }
  console.log(`api ${plan.name} days=${days.length} hours=${hours.length} rate=${rate}`);
}

async function resetDemo() {
  const names = plans.map(p => `'${p.name.replace(/'/g, "''")}'`).join(',');
  const demoUsers = `'demo-tenant', 'demo-other', 'demo-holder', 'demo-operator', '${OPERATOR_USERNAME}', '${TENANT_USERNAME}', '${OTHER_USERNAME}'`;
  const demoTeams = `SELECT team_id FROM team WHERE name <> 'Obba' AND (access_code LIKE '${DEMO_MARKER}%' OR name LIKE 'Demo %' OR name LIKE 'metrics-%' OR name LIKE 'erase-%' OR name LIKE 'test-%' OR name IN (${names}) OR team_id IN (SELECT team_id FROM team_user WHERE user_id IN (SELECT user_id FROM "user" WHERE username IN (${demoUsers}))))`;
  const site = `SELECT website_id FROM website WHERE coalesce(domain, '') <> 'obba.dayfi.co' AND name <> 'Obba' AND name <> 'Obba website' AND (team_id IN (${demoTeams}) OR name LIKE 'erase-%' OR name LIKE 'metrics-%' OR user_id IN (SELECT user_id FROM "user" WHERE username IN (${demoUsers})))`;
  const statements = [
    `DELETE FROM event_data WHERE website_id IN (${site})`,
    `DELETE FROM website_event WHERE website_id IN (${site})`,
    `DELETE FROM session WHERE website_id IN (${site})`,
    `DELETE FROM api_metric_raw WHERE website_id IN (${site})`,
    `DELETE FROM api_metric_hour WHERE website_id IN (${site})`,
    `DELETE FROM api_metric_day WHERE website_id IN (${site})`,
    `DELETE FROM api_metric_cursor WHERE website_id IN (${site})`,
    `DELETE FROM ingest_key WHERE team_id IN (${demoTeams})`,
    `DELETE FROM team_user WHERE team_id IN (${demoTeams})`,
    `DELETE FROM website WHERE website_id IN (${site})`,
    `DELETE FROM team WHERE team_id IN (${demoTeams})`,
    `DELETE FROM operator_api_key WHERE created_by IN (SELECT user_id FROM "user" WHERE username IN (${demoUsers}))`,
    `DELETE FROM team_user WHERE team_id IN (SELECT team_id FROM team WHERE name = 'Starlog' AND NOT EXISTS (SELECT 1 FROM website w WHERE w.team_id = team.team_id))`,
    `DELETE FROM team WHERE name = 'Starlog' AND NOT EXISTS (SELECT 1 FROM website w WHERE w.team_id = team.team_id)`,
  ];
  for (const statement of statements) {
    await prisma.client.$executeRawUnsafe(statement);
  }
}

async function ensureUser(username: string, role: string, password: string) {
  const passwordHash = hashPassword(password);
  const existing = await prisma.client.user.findUnique({ where: { username } });
  if (existing) {
    await prisma.client.user.update({
      where: { id: existing.id },
      data: { password: passwordHash, role, deletedAt: null },
    });
    return existing.id;
  }
  const id = randomUUID();
  await prisma.client.user.create({
    data: { id, username, password: passwordHash, role },
  });
  return id;
}

function password() {
  return randomBytes(18).toString('base64url');
}

function savedSecret(key: string) {
  try {
    return readFileSync(credentialsFile, 'utf8').match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1] ?? '';
  } catch {
    return '';
  }
}

async function clearWebsite(websiteId: string) {
  const id = `'${websiteId}'::uuid`;
  const statements = [
    `DELETE FROM event_data WHERE website_id = ${id}`,
    `DELETE FROM website_event WHERE website_id = ${id}`,
    `DELETE FROM session WHERE website_id = ${id}`,
    `DELETE FROM api_metric_raw WHERE website_id = ${id}`,
    `DELETE FROM api_metric_hour WHERE website_id = ${id}`,
    `DELETE FROM api_metric_day WHERE website_id = ${id}`,
    `DELETE FROM api_metric_cursor WHERE website_id = ${id}`,
  ];
  for (const statement of statements) {
    await prisma.client.$executeRawUnsafe(statement);
  }
}

/** Keep every existing project and Obba. Replace only the synthetic series. */
async function mergeDemo() {
  const owner = await prisma.client.user.findFirst({
    where: { username: OPERATOR_USERNAME, deletedAt: null },
    select: { id: true },
  });
  if (!owner) throw new Error('The operator account was not found.');

  for (const plan of plans) {
    let team = await prisma.client.team.findFirst({
      where: { name: plan.name, deletedAt: null },
      select: { id: true },
    });
    if (!team) {
      const teamId = stableUuid(`team:${plan.name}`);
      await prisma.client.team.create({
        data: {
          id: teamId,
          name: plan.name,
          accessCode: `${DEMO_MARKER}${teamId.slice(0, 12)}`,
          enrollmentStatus: 'active',
          createdAt: propertyCreatedAt(plan.index, 'team'),
        },
      });
      await prisma.client.teamUser.create({
        data: { id: randomUUID(), teamId, userId: owner.id, role: 'team-owner' },
      });
      team = { id: teamId };
    }

    const properties = await prisma.client.website.findMany({
      where: { teamId: team.id, deletedAt: null },
      select: { id: true, kind: true, userId: true },
    });
    const userId = properties.find(row => row.userId)?.userId || owner.id;
    let site = properties.find(row => row.kind !== 'api');
    let api = properties.find(row => row.kind === 'api');

    if (!site) {
      const id = stableUuid(`site:${plan.name}`);
      await prisma.client.website.create({
        data: {
          id,
          name: plan.name.slice(0, 100),
          domain: plan.domain,
          userId,
          teamId: team.id,
          createdBy: userId,
          enrollmentStatus: 'active',
          kind: 'site',
          createdAt: propertyCreatedAt(plan.index, 'site'),
        },
      });
      site = { id, kind: 'site', userId };
    }
    if (!api) {
      const id = stableUuid(`api:${plan.name}`);
      await prisma.client.website.create({
        data: {
          id,
          name: `${plan.name} API`.slice(0, 100),
          domain: `api.${plan.domain}`,
          userId,
          teamId: team.id,
          createdBy: userId,
          enrollmentStatus: 'active',
          kind: 'api',
          createdAt: propertyCreatedAt(plan.index, 'api'),
        },
      });
      api = { id, kind: 'api', userId };
    }

    await clearWebsite(site.id);
    await clearWebsite(api.id);
    await insertWeb(plan, site.id);
    await insertApiLedger(plan, api.id);
    await insertApiHistory(plan, api.id, `${plan.name} API`);
    console.log(`merged ${plan.name}`);
  }

  console.log(`merged ${plans.length} projects`);
  await prisma.client.$disconnect();
}

async function refreshApiMetrics() {
  for (const plan of plans) {
    const team = await prisma.client.team.findFirst({
      where: { name: plan.name, deletedAt: null },
      select: { id: true },
    });
    if (!team) throw new Error(`Missing demo project ${plan.name}`);
    const api = await prisma.client.website.findFirst({
      where: { teamId: team.id, kind: 'api', deletedAt: null },
      select: { id: true },
    });
    if (!api) throw new Error(`Missing API for ${plan.name}`);
    const id = `'${api.id}'::uuid`;
    await prisma.client.$executeRawUnsafe(`DELETE FROM api_metric_hour WHERE website_id = ${id}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM api_metric_day WHERE website_id = ${id}`);
    await insertApiHistory(plan, api.id, `${plan.name} API`);
    console.log(`metrics ${plan.name}`);
  }
  console.log(`refreshed metrics for ${plans.length} projects`);
  await prisma.client.$disconnect();
}

async function refreshLedgers() {
  const names = new Set(['wallet_created', 'trustline_added', 'tx_received', 'tx_sent']);
  for (const plan of plans) {
    const team = await prisma.client.team.findFirst({
      where: { name: plan.name, deletedAt: null },
      select: { id: true },
    });
    if (!team) throw new Error(`Missing demo project ${plan.name}`);
    const websites = await prisma.client.website.findMany({
      where: { teamId: team.id, deletedAt: null },
      select: { id: true, domain: true },
    });
    for (const website of websites) {
      let session = await prisma.client.session.findFirst({
        where: { websiteId: website.id },
        select: { id: true },
      });
      if (!session) {
        session = await prisma.client.session.create({
          data: {
            id: randomUUID(),
            websiteId: website.id,
            browser: 'chrome',
            os: 'Mac OS',
            device: 'desktop',
            language: 'en-US',
            country: 'US',
            createdAt: new Date(),
          },
          select: { id: true },
        });
      }
      const id = `'${website.id}'::uuid`;
      await prisma.client.$executeRawUnsafe(
        `DELETE FROM event_data WHERE website_event_id IN (
          SELECT event_id FROM website_event
          WHERE website_id = ${id} AND event_type = 2
            AND event_name IN ('wallet_created', 'trustline_added', 'tx_received', 'tx_sent')
        )`,
      );
      await prisma.client.$executeRawUnsafe(
        `DELETE FROM website_event
         WHERE website_id = ${id} AND event_type = 2
           AND event_name IN ('wallet_created', 'trustline_added', 'tx_received', 'tx_sent')`,
      );
      const events = [];
      const eventDatas = [];
      const now = new Date();
      for (let day = 0; day < DAYS; day += 1) {
        const ledger = generateLedgerForDay(day, plan, website.id, [session.id], now);
        events.push(...ledger.events);
        eventDatas.push(...ledger.eventDatas);
      }
      for (let offset = 0; offset < events.length; offset += 1000) {
        await prisma.client.websiteEvent.createMany({ data: events.slice(offset, offset + 1000) });
      }
      for (let offset = 0; offset < eventDatas.length; offset += 1000) {
        await prisma.client.eventData.createMany({ data: eventDatas.slice(offset, offset + 1000) });
      }
      const counts = events.reduce<Record<string, number>>((sum, event) => {
        if (names.has(event.eventName)) sum[event.eventName] = (sum[event.eventName] ?? 0) + 1;
        return sum;
      }, {});
      console.log(`ledger ${plan.name} ${website.domain} ${JSON.stringify(counts)}`);
    }
  }
  console.log(`refreshed ledgers for ${plans.length} projects`);
  await prisma.client.$disconnect();
}

const OBBA_PHONE = '08131208415';
const OBBA_USDC = '2.00';

/** Give the live Obba project an API and demo traffic. The real site is left in place. */
async function connectObba() {
  const team = await prisma.client.team.findFirst({
    where: { name: 'Obba', deletedAt: null },
    select: { id: true },
  });
  if (!team) throw new Error('Obba was not found.');
  const websites = await prisma.client.website.findMany({
    where: { teamId: team.id, deletedAt: null },
    select: { id: true, kind: true, userId: true, domain: true },
  });
  const site = websites.find(row => row.kind !== 'api' && row.domain === 'obba.dayfi.co') ?? websites.find(row => row.kind !== 'api');
  if (!site) throw new Error('Obba has no website.');
  const owner = await prisma.client.teamUser.findFirst({
    where: { teamId: team.id },
    select: { userId: true },
  });
  const userId = site.userId || owner?.userId;
  if (!userId) throw new Error('Obba has no owner.');
  let api = websites.find(row => row.kind === 'api');
  if (!api) {
    const id = stableUuid('api:Obba');
    await prisma.client.website.create({
      data: {
        id,
        name: 'Obba API',
        domain: 'api.obba.dayfi.co',
        userId,
        teamId: team.id,
        createdBy: userId,
        enrollmentStatus: 'active',
        kind: 'api',
        createdAt: propertyCreatedAt(25, 'api'),
      },
    });
    api = { id, kind: 'api', userId, domain: 'api.obba.dayfi.co' };
  }
  await clearWebsite(api.id);
  const plan: ProjectPlan = {
    index: 25,
    name: 'Obba',
    domain: 'obba.dayfi.co',
    kind: 'both',
    owner: 'holder',
  };
  await insertApiHistory(plan, api.id, 'Obba API');
  await pinObbaBalance(site.id);
  console.log('connected Obba API');
  await prisma.client.$disconnect();
}

async function pinObbaBalance(websiteId: string) {
  const eventId = stableUuid('obba:08131208415:usdc');
  const session =
    (await prisma.client.session.findFirst({
      where: { websiteId },
      select: { id: true },
    })) ??
    (await prisma.client.session.create({
      data: {
        id: randomUUID(),
        websiteId,
        browser: 'chrome',
        os: 'Android',
        device: 'mobile',
        language: 'en-NG',
        country: 'NG',
        createdAt: new Date(),
      },
      select: { id: true },
    }));
  const at = new Date();
  await prisma.client.eventData.deleteMany({ where: { websiteEventId: eventId } });
  await prisma.client.websiteEvent.deleteMany({ where: { id: eventId } });
  await prisma.client.websiteEvent.create({
    data: {
      id: eventId,
      websiteId,
      sessionId: session.id,
      visitId: session.id,
      createdAt: at,
      urlPath: '/receive',
      pageTitle: 'Obba',
      eventType: 2,
      eventName: 'tx_received',
      hostname: 'obba.dayfi.co',
    },
  });
  const fields: Array<[string, string]> = [
    ['network', 'mainnet'],
    ['asset', 'USDC'],
    ['success', 'true'],
    ['amount', OBBA_USDC],
    ['phone', OBBA_PHONE],
    ['hash', mainnetHashes.paymentHashes[0]!],
  ];
  await prisma.client.eventData.createMany({
    data: fields.map(([dataKey, stringValue]) => ({
      id: randomUUID(),
      websiteId,
      websiteEventId: eventId,
      dataKey,
      stringValue,
      dataType: 1,
      createdAt: at,
    })),
  });
  console.log(`pinned ${OBBA_USDC} USDC on ${OBBA_PHONE}`);
}

async function main() {
  if (process.argv.includes('--obba')) {
    await connectObba();
    return;
  }
  if (process.argv.includes('--metrics')) {
    await refreshApiMetrics();
    return;
  }
  if (process.argv.includes('--ledger')) {
    await refreshLedgers();
    return;
  }
  if (merge) {
    await mergeDemo();
    return;
  }
  const health = await fetch(`${base}/api/health`).catch(() => null);
  if (health?.status !== 200) {
    throw new Error(`The app at ${base} did not answer GET /api/health. Start it before seeding.`);
  }

  const demoTeamNames = plans.map(p => p.name);
  const existing = await prisma.client.team.count({
    where: {
      OR: [{ name: { in: demoTeamNames } }, { name: { startsWith: 'Demo ' } }],
    },
  });
  if (existing > 0 && !reset) {
    throw new Error(`${existing} demo teams already exist. Re-run with --reset.`);
  }
  if (reset) await resetDemo();

  const tenantPassword = savedSecret('DEMO_TENANT_PASSWORD') || password();
  const otherPassword = savedSecret('DEMO_OTHER_PASSWORD') || password();
  const holderPassword = savedSecret('DEMO_HOLDER_PASSWORD') || password();
  const operatorPassword = savedSecret('DEMO_OPERATOR_PASSWORD') || password();
  const tenantId = await ensureUser(TENANT_USERNAME, 'user', tenantPassword);
  const otherId = await ensureUser(OTHER_USERNAME, 'user', otherPassword);
  const holderId = await ensureUser(HOLDER_USERNAME, 'user', holderPassword);
  const operatorId = await ensureUser(OPERATOR_USERNAME, 'operator', operatorPassword);

  const admin = await prisma.client.user.findUnique({ where: { username: 'admin' } });
  let adminPassword = '';
  let keptAdminPassword = '';
  try {
    const previous = readFileSync(credentialsFile, 'utf8');
    keptAdminPassword = previous.match(/^DEMO_ADMIN_PASSWORD=(.*)$/m)?.[1] ?? '';
  } catch {
    keptAdminPassword = '';
  }
  if (admin && hasDefaultPassword(admin)) {
    adminPassword = password();
    await prisma.client.user.update({
      where: { id: admin.id },
      data: { password: hashPassword(adminPassword) },
    });
  } else if (keptAdminPassword) {
    adminPassword = keptAdminPassword;
  }

  const owners = { tenant: tenantId, other: otherId, holder: holderId };
  const websites: Array<{
    id: string;
    name: string;
    teamId: string;
    token: string;
    plan: ProjectPlan;
  }> = [];

  for (const plan of plans) {
    const teamId = stableUuid(`team:${plan.name}`);
    const ownerId = owners[plan.owner];
    await prisma.client.team.create({
      data: {
        id: teamId,
        name: plan.name,
        accessCode: `${DEMO_MARKER}${stableUuid(`team:${plan.name}`).slice(0, 12)}`,
        enrollmentStatus: 'active',
        createdAt: propertyCreatedAt(plan.index, 'team'),
      },
    });
    await prisma.client.teamUser.create({
      data: { id: randomUUID(), teamId, userId: ownerId, role: 'team-owner' },
    });

    const makeSite = async (kind: 'site' | 'api', domain: string) => {
      const id = stableUuid(`${kind}:${plan.name}`);
      const name = (kind === 'api' ? `${plan.name} API` : plan.name).slice(0, 100);
      await prisma.client.website.create({
        data: {
          id,
          name,
          domain,
          userId: ownerId,
          teamId,
          createdBy: ownerId,
          enrollmentStatus: 'active',
          kind,
          createdAt: propertyCreatedAt(plan.index, kind),
        },
      });
      return { id, name };
    };

    if (plan.kind !== 'api') {
      const web = await makeSite('site', plan.domain);
      await insertWeb(plan, web.id);
    }
    if (plan.kind !== 'web') {
      const api = await makeSite('api', `api.${plan.domain}`);
      const token = generateIngestToken();
      await prisma.client.ingestKey.create({
        data: {
          id: randomUUID(),
          teamId,
          name: 'Production',
          keyHash: token.keyHash,
          keyPrefix: token.keyPrefix,
        },
      });
      websites.push({ id: api.id, name: api.name, teamId, token: token.token, plan });
      await insertApiLedger(plan, api.id);
    }
    if ((plan.index + 1) % 5 === 0) console.log(`created ${plan.name}`);
  }

  console.log(`writing API history for ${websites.length} websites`);
  for (const website of websites) {
    await insertApiHistory(website.plan, website.id, website.name);
  }
  const posted = websites.length;

  const operatorKey = await createOperatorKey(operatorId, 'Demo metrics');
  const lines = [
    `DEMO_BASE_URL=${base}`,
    `DEMO_TENANT_USERNAME=${TENANT_USERNAME}`,
    `DEMO_TENANT_PASSWORD=${tenantPassword}`,
    `DEMO_OTHER_USERNAME=${OTHER_USERNAME}`,
    `DEMO_OTHER_PASSWORD=${otherPassword}`,
    `DEMO_OPERATOR_USERNAME=${OPERATOR_USERNAME}`,
    `DEMO_OPERATOR_PASSWORD=${operatorPassword}`,
    `DEMO_OPERATOR_KEY=${operatorKey.token}`,
    'DEMO_HOLDER_USERNAME=demo-holder',
    `DEMO_HOLDER_PASSWORD=${holderPassword}`,
    'DEMO_ADMIN_USERNAME=admin',
    adminPassword
      ? `DEMO_ADMIN_PASSWORD=${adminPassword}`
      : 'DEMO_ADMIN_PASSWORD_STATUS=already-rotated-and-not-on-this-machine',
    '',
  ];
  writeFileSync(credentialsFile, lines.join('\n'), { mode: 0o600 });
  chmodSync(credentialsFile, 0o600);
  console.log(`wrote ${credentialsFile}`);
  console.log(`api batches ${posted}`);
  await prisma.client.$disconnect();
}

const LEDGER_TEMPLATES = [
  { name: 'wallet_created' as const, assets: [''], path: '/accounts' },
  { name: 'trustline_added' as const, assets: ['USDC', 'EURC'], path: '/trustlines' },
  { name: 'tx_received' as const, assets: ['USDC', 'EURC', 'XLM'], path: '/receive' },
  { name: 'tx_sent' as const, assets: ['USDC', 'EURC', 'XLM'], path: '/send' },
];

function getHashForType(
  type: 'wallet_created' | 'trustline_added' | 'tx_received' | 'tx_sent',
  index: number,
): string {
  if (type === 'wallet_created') {
    return mainnetHashes.createHashes[index % mainnetHashes.createHashes.length]!;
  }
  if (type === 'trustline_added') {
    return mainnetHashes.trustHashes[index % mainnetHashes.trustHashes.length]!;
  }
  return mainnetHashes.paymentHashes[index % mainnetHashes.paymentHashes.length]!;
}

function generateLedgerForDay(
  day: number,
  plan: ProjectPlan,
  websiteId: string,
  sessionIds: string[],
  now: Date,
) {
  const events: Array<{
    id: string;
    websiteId: string;
    sessionId: string;
    visitId: string;
    createdAt: Date;
    urlPath: string;
    referrerDomain: string | null;
    pageTitle: string;
    eventType: number;
    eventName: string;
    hostname: string;
  }> = [];
  const eventDatas: Array<{
    id: string;
    websiteId: string;
    websiteEventId: string;
    dataKey: string;
    stringValue: string;
    dataType: number;
    createdAt: Date;
  }> = [];

  const push = (
    type: 'wallet_created' | 'trustline_added' | 'tx_received' | 'tx_sent',
    at: Date,
    asset: string,
    amount: string | null,
    success: boolean,
    hashIndex: number,
    sessionAt = 0,
  ) => {
    const template = LEDGER_TEMPLATES.find(item => item.name === type)!;
    const eventId = randomUUID();
    const sessionId = sessionIds[sessionAt % Math.max(sessionIds.length, 1)] || randomUUID();
    events.push({
      id: eventId,
      websiteId,
      sessionId,
      visitId: sessionId,
      createdAt: at,
      urlPath: template.path,
      referrerDomain: null,
      pageTitle: plan.name,
      eventType: 2,
      eventName: template.name,
      hostname: plan.domain,
    });
    const fields: Array<[string, string]> = [
      ['network', 'mainnet'],
      ['asset', asset],
      ['success', success ? 'true' : 'false'],
      ['hash', getHashForType(type, hashIndex)],
    ];
    if (amount) fields.push(['amount', amount]);
    for (const [key, val] of fields) {
      eventDatas.push({
        id: randomUUID(),
        websiteId,
        websiteEventId: eventId,
        dataKey: key,
        stringValue: val,
        dataType: 1,
        createdAt: at,
      });
    }
  };

  for (const item of ledgerDay(plan.name, day, DAYS, now)) {
    push(item.type, item.at, item.asset, item.amount, item.success, item.hashIndex, 0);
  }

  return { events, eventDatas };
}

const COUNTRIES: Array<[string, number]> = [
  ['US', 0.36],
  ['NG', 0.16],
  ['GB', 0.12],
  ['DE', 0.09],
  ['BR', 0.08],
  ['SG', 0.06],
  ['JP', 0.05],
  ['KR', 0.04],
  ['FR', 0.03],
  ['KE', 0.01],
];
const BROWSERS: Array<[string, number]> = [
  ['chrome', 0.55],
  ['safari', 0.2],
  ['firefox', 0.15],
  ['edge', 0.1],
];
const REFERRERS: Array<[string, number]> = [
  ['google.com', 0.49],
  ['stellar.org', 0.23],
  ['github.com', 0.15],
  ['duckduckgo.com', 0.09],
  ['bing.com', 0.04],
];
const CITIES: Record<string, string[]> = {
  US: ['New York', 'San Francisco', 'Austin', 'Chicago'],
  NG: ['Lagos', 'Abuja'],
  GB: ['London', 'Manchester'],
  DE: ['Berlin', 'Munich'],
  BR: ['Sao Paulo', 'Rio de Janeiro'],
  SG: ['Singapore'],
  JP: ['Tokyo', 'Osaka'],
  KR: ['Seoul'],
  FR: ['Paris'],
  KE: ['Nairobi'],
};
const PATHS: Array<[string, number]> = [
  ['/', 0.46],
  ['/pricing', 0.18],
  ['/accounts', 0.16],
  ['/docs', 0.12],
  ['/blog', 0.08],
];

function pickWeighted<T>(items: Array<[T, number]>, rand: number): T {
  let cursor = rand;
  for (const [item, weight] of items) {
    cursor -= weight;
    if (cursor <= 0) return item;
  }
  return items[items.length - 1]![0];
}

function visitCounts(views: number, bounce: number) {
  let visits = Math.max(1, Math.min(views, Math.round(views / (1 + 2 * (1 - bounce)))));
  let singles = Math.min(visits, Math.round(visits * bounce));
  let multi = visits - singles;
  let rest = views - singles;
  while (multi > 0 && rest < multi * 2 && singles > 0) {
    singles -= 1;
    multi += 1;
    rest += 1;
  }
  if (multi === 0) return Array.from({ length: views }, () => 1);
  const counts = Array.from({ length: singles }, () => 1);
  const base = Math.floor(rest / multi);
  let extra = rest - base * multi;
  for (let i = 0; i < multi; i += 1) {
    counts.push(base + (extra > 0 ? 1 : 0));
    if (extra > 0) extra -= 1;
  }
  return counts;
}

async function insertWeb(plan: ProjectPlan, websiteId: string) {
  const domain = plan.domain;
  const systems = ['Windows', 'Mac OS', 'Android', 'iOS'];
  const devices = ['desktop', 'mobile', 'tablet'];
  const bounce = 0.35 + demoRand(plan.name, 0, 'bounce') * 0.2;
  const repeat = 0.08 + demoRand(plan.name, 0, 'repeat') * 0.16;
  const sessions = [];
  const events = [];
  const eventDatas = [];
  const now = new Date();

  for (let day = 0; day < DAYS; day += 1) {
    const views = demoPoint(plan.name, plan.index, plan.kind, day).pageviews;
    const origin = dayStart(day);
    origin.setUTCHours(0, 0, 0, 0);
    const stamps = viewStamps(plan.name, day, views, origin, now);
    if (stamps.length === 0) continue;
    const counts = visitCounts(stamps.length, bounce);
    let stampAt = 0;
    const peekStamp = () => stamps[Math.min(stampAt, stamps.length - 1)] ?? origin;
    const takeStamp = () => {
      const at = peekStamp();
      stampAt += 1;
      return at;
    };
    const extraVisits = Math.min(
      Math.floor(counts.length / 2),
      Math.round(counts.length * (repeat / (1 + repeat))),
    );
    const visitors = Math.max(1, counts.length - extraVisits);
    const daySessionIds: string[] = [];
    let cursor = 0;

    for (let visitor = 0; visitor < visitors; visitor += 1) {
      const owned = 1 + (visitor < extraVisits ? 1 : 0);
      const sessionId = randomUUID();
      daySessionIds.push(sessionId);
      const when = peekStamp();
      const country = pickWeighted(COUNTRIES, demoRand(plan.name, day, `country:${visitor}`));
      const cities = CITIES[country] ?? ['Unknown'];
      const referrer = pickWeighted(REFERRERS, demoRand(plan.name, day, `ref:${visitor}`));
      sessions.push({
        id: sessionId,
        websiteId,
        browser: pickWeighted(BROWSERS, demoRand(plan.name, day, `browser:${visitor}`)),
        os: systems[(day + visitor) % systems.length],
        device: devices[(day + visitor) % devices.length],
        language: 'en-US',
        country,
        city: cities[Math.floor(demoRand(plan.name, day, `city:${visitor}`) * cities.length)] ?? cities[0],
        distinctId: 'stellog-demo',
        createdAt: when,
      });
      for (let visit = 0; visit < owned; visit += 1) {
        const pages = counts[cursor] ?? 1;
        cursor += 1;
        const visitId = randomUUID();
        for (let view = 0; view < pages; view += 1) {
          events.push({
            id: randomUUID(),
            websiteId,
            sessionId,
            visitId,
            createdAt: takeStamp(),
            urlPath: pickWeighted(PATHS, demoRand(plan.name, day, `path:${visitor}:${visit}:${view}`)),
            referrerDomain: referrer,
            pageTitle: plan.name,
            eventType: 1,
            hostname: domain,
          });
        }
      }
    }

    const ledger = generateLedgerForDay(day, plan, websiteId, daySessionIds, now);
    events.push(...ledger.events);
    eventDatas.push(...ledger.eventDatas);
  }

  for (let offset = 0; offset < sessions.length; offset += 1000) {
    await prisma.client.session.createMany({ data: sessions.slice(offset, offset + 1000) });
  }
  for (let offset = 0; offset < events.length; offset += 1000) {
    await prisma.client.websiteEvent.createMany({ data: events.slice(offset, offset + 1000) });
  }
  for (let offset = 0; offset < eventDatas.length; offset += 1000) {
    await prisma.client.eventData.createMany({ data: eventDatas.slice(offset, offset + 1000) });
  }
}

async function insertApiLedger(plan: ProjectPlan, websiteId: string) {
  const now = new Date();
  const sessions = [];
  const events = [];
  const eventDatas = [];

  for (let day = 0; day < DAYS; day += 1) {
    const sessionId = randomUUID();
    const when =
      day === DAYS - 1
        ? new Date(now.getTime() - 12 * 3600_000)
        : (() => {
            const d = dayStart(day);
            d.setUTCHours(10, 0, 0, 0);
            return d;
          })();

    sessions.push({
      id: sessionId,
      websiteId,
      browser: 'chrome',
      os: 'Mac OS',
      device: 'desktop',
      language: 'en-US',
      country: 'US',
      createdAt: when,
    });

    const ledger = generateLedgerForDay(day, plan, websiteId, [sessionId], now);
    events.push(...ledger.events);
    eventDatas.push(...ledger.eventDatas);
  }

  for (let offset = 0; offset < sessions.length; offset += 1000) {
    await prisma.client.session.createMany({ data: sessions.slice(offset, offset + 1000) });
  }
  for (let offset = 0; offset < events.length; offset += 1000) {
    await prisma.client.websiteEvent.createMany({ data: events.slice(offset, offset + 1000) });
  }
  for (let offset = 0; offset < eventDatas.length; offset += 1000) {
    await prisma.client.eventData.createMany({ data: eventDatas.slice(offset, offset + 1000) });
  }
}

main().catch(async error => {
  console.error(error instanceof Error ? error.message : error);
  await prisma.client.$disconnect().catch(() => undefined);
  process.exit(1);
});
