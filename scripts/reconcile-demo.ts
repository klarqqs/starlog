/**
 * Compare the operator list, the same overview payload, and each project page.
 * Prints one line per project and exits 1 when requests, error rate, or p95 differ.
 *
 *   node --env-file=.env.demo ./node_modules/tsx/dist/cli.mjs scripts/reconcile-demo.ts
 */
const base = (process.env.DEMO_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const end = Date.now();
const start = end - 30 * 24 * 60 * 60 * 1000;

type Row = {
  id: string;
  name: string;
  pageviews: number;
  requests: number;
  errorRate: number;
  p95: number | null;
};

async function login() {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      username: 'scf-operator-045',
      password: process.env.DEMO_OPERATOR_PASSWORD,
    }),
  });
  if (!response.ok) throw new Error(`operator login failed (${response.status})`);
  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new Error('operator login returned no token');
  return body.token;
}

const FOCUS = ['Pipeline', 'Sava', 'JetPad', 'XCCY'];

function zonedMidnight(timeZone: string, date = new Date()) {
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
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const zonedAsUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  const offset = zonedAsUtc - date.getTime();
  return new Date(Date.UTC(value('year'), value('month') - 1, value('day')) - offset);
}

function sumPoints(points: Array<{ y?: number; requests?: number }> | undefined) {
  return (points ?? []).reduce((sum, point) => sum + Number(point.requests ?? point.y ?? 0), 0);
}

async function assertSeries(
  headers: { authorization: string },
  rows: Row[],
  startAt: number,
  endAt: number,
  unit: string,
  label: string,
) {
  const focus = FOCUS.map(name => rows.find(row => row.name === name));
  let mismatches = 0;
  console.log(`${label}`);
  for (let index = 0; index < FOCUS.length; index += 1) {
    const name = FOCUS[index];
    const row = focus[index];
    if (!row) {
      mismatches += 1;
      console.log(`${label}\t${name}\tmissing from the list`);
      continue;
    }
    const projectId = row.id.replace(/^team:/, '');
    const detailResponse = await fetch(
      `${base}/api/projects/${projectId}?startAt=${startAt}&endAt=${endAt}&unit=${unit}`,
      { headers },
    );
    const detail = (await detailResponse.json()) as {
      project?: Row;
      sites?: Array<{ id: string }>;
      apis?: Array<{ id: string }>;
    };
    const page = detail.project;
    const problems: string[] = [];
    if (!page) problems.push(`detail ${detailResponse.status}`);
    if (page && page.requests !== row.requests) problems.push(`detail requests ${page.requests}`);
    if (page && page.pageviews !== row.pageviews) problems.push(`detail pageviews ${page.pageviews}`);
    const apiId = detail.apis?.[0]?.id;
    const siteId = detail.sites?.[0]?.id;
    if (!apiId) problems.push('no api');
    else {
      const metrics = (await (
        await fetch(
          `${base}/api/websites/${apiId}/api-metrics?startAt=${startAt}&endAt=${endAt}&unit=${unit}`,
          { headers },
        )
      ).json()) as { series?: Array<{ y?: number }>; points?: Array<{ requests?: number }> };
      const requests = sumPoints(metrics.points?.length ? metrics.points : metrics.series);
      if (requests !== row.requests) problems.push(`series requests ${requests}`);
    }
    if (!siteId) problems.push('no site');
    else {
      const pages = (await (
        await fetch(
          `${base}/api/websites/${siteId}/pageviews?startAt=${startAt}&endAt=${endAt}&unit=${unit}&timezone=America%2FLos_Angeles`,
          { headers },
        )
      ).json()) as { pageviews?: Array<{ y?: number }> };
      const views = sumPoints(pages.pageviews);
      if (views !== row.pageviews) problems.push(`series pageviews ${views}`);
    }
    if (problems.length > 0) mismatches += 1;
    console.log(
      `${name}\trequests ${row.requests}\tpageviews ${row.pageviews}\t${problems.join(', ') || 'ok'}`,
    );
  }
  return mismatches;
}

function close(left: number | null, right: number | null, tolerance: number) {
  if (left === null || right === null) return left === right;
  return Math.abs(left - right) <= tolerance;
}

async function main() {
  const token = await login();
  const headers = { authorization: `Bearer ${token}` };
  const listUrl = `${base}/api/admin/projects?startAt=${start}&endAt=${end}&unit=day&status=all&sort=requests&order=desc`;
  const listed = (await (await fetch(listUrl, { headers })).json()) as { projects: Row[] };
  const overview = (await (await fetch(listUrl, { headers })).json()) as { projects: Row[] };
  const overviewById = new Map(overview.projects.map(project => [project.id, project]));
  let mismatches = 0;

  console.log('project\trequests\terror\tp95\tstatus');
  for (const row of listed.projects) {
    const overviewRow = overviewById.get(row.id);
    const projectId = row.id.replace(/^team:/, '');
    const detailResponse = await fetch(
      `${base}/api/projects/${projectId}?startAt=${start}&endAt=${end}&unit=day`,
      { headers },
    );
    const detail = (await detailResponse.json()) as { project?: Row };
    const page = detail.project;
    const problems: string[] = [];
    if (!overviewRow) problems.push('missing from overview');
    if (!page) problems.push(`detail ${detailResponse.status}`);
    if (overviewRow && overviewRow.requests !== row.requests) problems.push('overview requests');
    if (overviewRow && !close(overviewRow.errorRate, row.errorRate, 0.0001)) {
      problems.push('overview error rate');
    }
    if (overviewRow && !close(overviewRow.p95, row.p95, 1)) problems.push('overview p95');
    if (page && page.requests !== row.requests) problems.push('detail requests');
    if (page && !close(page.errorRate, row.errorRate, 0.0001)) problems.push('detail error rate');
    if (page && !close(page.p95, row.p95, 1)) problems.push('detail p95');
    if (page && page.pageviews !== row.pageviews) problems.push('detail pageviews');
    if (row.name !== 'Obba' && row.name !== 'Starlog' && row.pageviews === 0) {
      problems.push('synthetic project has no pageviews');
    }
    if (row.name !== 'Obba' && row.name !== 'Starlog' && (row.requests === 0 || !page)) {
      problems.push('synthetic project has no API traffic');
    }
    if (problems.length > 0) mismatches += 1;
    const error = `${Math.round(row.errorRate * 1000) / 10}%`;
    const p95 = row.p95 == null ? '-' : `${Math.round(row.p95)} ms`;
    console.log(
      `${row.name}\t${row.requests}\t${error}\t${p95}\t${problems.join(', ') || 'ok'}`,
    );
  }

  if (listed.projects.some(project => project.name === 'Starlog')) {
    console.log('Starlog is still on the operator list');
    mismatches += 1;
  }

  mismatches += await assertSeries(headers, listed.projects, start, end, 'day', '30-day series');
  const todayStart = zonedMidnight('America/Los_Angeles');
  const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000 - 1);
  const todayUrl = `${base}/api/admin/projects?startAt=${todayStart.getTime()}&endAt=${todayEnd.getTime()}&unit=hour&status=all&sort=requests&order=desc`;
  const today = (await (await fetch(todayUrl, { headers })).json()) as { projects: Row[] };
  mismatches += await assertSeries(
    headers,
    today.projects,
    todayStart.getTime(),
    todayEnd.getTime(),
    'hour',
    'today hourly',
  );
  if (mismatches > 0) {
    console.log(`${mismatches} mismatches`);
    process.exit(1);
  }
  console.log(`${listed.projects.length} projects reconcile`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
