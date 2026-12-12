'use client';

import { Dialog, Modal } from '@umami/react-zen';
import { useState } from 'react';
import { MetricLabel } from '@/components/metrics/MetricLabel';
import { formatLongNumber } from '@/lib/format';
import { percentFilter } from '@/lib/filters';
import type { Audience } from '@/stellog/project-traffic';

const PREVIEW = 5;

export type ShareTab = {
  id: string;
  label: string;
  type: string;
  rows: Array<Audience['path'][number] & Record<string, unknown>>;
};

/** Pages, sources, browsers, and countries summed across every project. */
export function OverviewAudience({ audience }: { audience: Audience }) {
  return (
    <div className="stellog-audience">
      <ShareCard title="Top pages" tabs={[{ id: 'path', label: 'Path', type: 'path', rows: audience.path }]} />
      <ShareCard title="Sources" tabs={[{ id: 'referrer', label: 'Referrers', type: 'referrer', rows: audience.referrer }]} />
      <ShareCard title="Browsers" tabs={[{ id: 'browser', label: 'Browsers', type: 'browser', rows: audience.browser }]} />
      <ShareCard title="Countries" tabs={[{ id: 'country', label: 'Countries', type: 'country', rows: audience.country }]} />
    </div>
  );
}

export function ShareCard({
  title,
  tabs,
  loading,
  onTab,
}: {
  title: string;
  tabs: ShareTab[];
  loading?: boolean;
  onTab?: (id: string) => void;
}) {
  const [tabId, setTabId] = useState(tabs[0]?.id ?? '');
  const [open, setOpen] = useState(false);
  const tab = tabs.find(item => item.id === tabId) ?? tabs[0];
  const items = tab
    ? percentFilter(tab.rows).map(({ x, y, z, ...rest }) => ({
        label: String(x ?? ''),
        count: Number(y) || 0,
        percent: Number(z) || 0,
        ...rest,
      }))
    : [];
  const shown = items.slice(0, PREVIEW);

  return (
    <section className="stellog-card stellog-share-card">
      <div className="stellog-audience-head">
        <h2>{title}</h2>
        {tabs.length > 1 && (
          <div className="stellog-segment stellog-segment-sm" role="group" aria-label={title}>
            {tabs.map(item => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === tab?.id}
                onClick={() => {
                  setTabId(item.id);
                  onTab?.(item.id);
                  setOpen(false);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {loading ? (
        <div className="stellog-shimmer stellog-share-shimmer" />
      ) : (
        <div className="stellog-share-list">
          {shown.map((row, index) => (
            <ShareRow key={`${row.label}-${index}`} type={tab?.type ?? ''} row={row} />
          ))}
        </div>
      )}
      {!loading && items.length > PREVIEW && (
        <button type="button" className="stellog-overview-link stellog-more" onClick={() => setOpen(true)}>
          More
        </button>
      )}
      {open && tab && (
        <Modal placement="center" isOpen={open} onOpenChange={setOpen}>
          <Dialog title={title} style={{ width: 480, maxHeight: 'calc(100dvh - 80px)', overflowY: 'auto' }}>
            <div className="stellog-share-list">
              {items.map((row, index) => (
                <ShareRow key={`${row.label}-${index}`} type={tab.type} row={row} />
              ))}
            </div>
          </Dialog>
        </Modal>
      )}
    </section>
  );
}

function ShareRow({
  type,
  row,
}: {
  type: string;
  row: { label: string; count: number; percent: number; country?: string };
}) {
  return (
    <div className="stellog-share" style={{ ['--share' as string]: `${Math.max(row.percent, 2)}%` }}>
      <i />
      <span>
        <MetricLabel type={type} data={row} />
      </span>
      <b>
        {formatLongNumber(row.count)}
        <em>{Math.round(row.percent)}%</em>
      </b>
    </div>
  );
}
