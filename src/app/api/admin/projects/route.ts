import { parseRequest } from '@/lib/request';
import { badRequest, json, unauthorized } from '@/lib/response';
import {
  clockAudience,
  clockProject,
  clockSeries,
  clockSparks,
  isClockProject,
  mergeAudience,
  mergeSeries,
} from '@/stellog/demo-clock';
import { canReadOperatorProjects } from '@/stellog/operator-auth';
import { getEnrollmentMode } from '@/stellog/operator-enrollment';
import { readOperatorProjects, readProjectSparks, readUsageSeries } from '@/stellog/operator-metrics';
import { compareProjects } from '@/stellog/operator-report';
import { metricsWindow, operatorMetricsQuery } from '@/stellog/operator-query';
import { readAudience } from '@/stellog/project-traffic';

export async function GET(request: Request) {
  const { auth, query, error } = await parseRequest(request, operatorMetricsQuery);
  if (error) return error();
  if (!canReadOperatorProjects(auth?.user)) return unauthorized();

  const windowError = metricsWindow(query.startAt, query.endAt);
  if (windowError) return badRequest({ message: windowError });

  const start = new Date(query.startAt);
  const end = new Date(query.endAt);
  const now = new Date();
  const [stored, enrollmentMode] = await Promise.all([
    readOperatorProjects(start, end, {
      unit: query.unit || undefined,
      q: query.q,
      status: query.status,
      sort: query.sort,
      order: query.order,
    }),
    getEnrollmentMode(),
  ]);
  const sort = query.sort ?? 'requests';
  const order = query.order ?? 'desc';
  const projects = stored
    .map(project => clockProject(project, start, end, now))
    .sort((left, right) => compareProjects(left, right, sort, order));
  const sample = projects.filter(project => isClockProject(project.name));
  const sampleIds = new Set(sample.flatMap(project => project.websiteIds));
  const realIds = [...new Set(projects.flatMap(project => project.websiteIds))].filter(id => !sampleIds.has(id));
  const pageviews = sample.reduce((sum, project) => sum + project.pageviews, 0);
  const visitors = sample.reduce((sum, project) => sum + project.visitors, 0);
  const [series, audience, sparks] = await Promise.all([
    readUsageSeries(realIds, start, end),
    readAudience(realIds, start, end),
    readProjectSparks(
      projects.filter(project => !isClockProject(project.name)),
      end,
    ),
  ]);

  const response = json({
    enrollmentMode,
    projects: projects.map(project => ({
      ...project,
      spark: isClockProject(project.name) ? clockSparks(project.name, end, 14, now) : (sparks[project.id] ?? []),
    })),
    series: mergeSeries(series, clockSeries(sample.map(project => project.name), start, end, now)),
    audience: mergeAudience(audience, clockAudience(pageviews, visitors)),
  });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
