'use client';

import { ShareCard } from '@/components/metrics/OverviewAudience';
import type { ProjectBreakdown } from '@/stellog/project-view';

const GROUPS = [
  {
    title: 'Pages',
    tabs: [
      { id: 'path', label: 'Path', type: 'path' },
      { id: 'entry', label: 'Entry page', type: 'entry' },
    ],
  },
  {
    title: 'Sources',
    tabs: [
      { id: 'referrer', label: 'Referrers', type: 'referrer' },
      { id: 'channel', label: 'Channels', type: 'channel' },
    ],
  },
  {
    title: 'Environment',
    tabs: [
      { id: 'browser', label: 'Browsers', type: 'browser' },
      { id: 'os', label: 'OS', type: 'os' },
    ],
  },
  {
    title: 'Location',
    tabs: [
      { id: 'country', label: 'Countries', type: 'country' },
      { id: 'city', label: 'Cities', type: 'city' },
    ],
  },
] as const;

/** Path, source, environment, and location for one website. */
export function ProjectAudience({ audience }: { audience: ProjectBreakdown }) {
  return (
    <div className="stellog-audience">
      {GROUPS.map(group => (
        <ShareCard
          key={group.title}
          title={group.title}
          tabs={group.tabs.map(tab => ({
            ...tab,
            rows: audience[tab.id],
          }))}
        />
      ))}
    </div>
  );
}
