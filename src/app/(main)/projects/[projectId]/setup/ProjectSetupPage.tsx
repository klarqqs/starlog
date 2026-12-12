'use client';

import { Button, Column, Dialog, DialogTrigger, Modal, Row, Text, useToast } from '@umami/react-zen';
import { useState } from 'react';
import { PageBody } from '@/components/common/PageBody';
import { useApi, useConfig } from '@/components/hooks';
import {
  exampleRequest,
  maskKey,
  maskPrefix,
  relativeTime,
  sampleKey,
  setupSubtitle,
  snippetOrigin,
  trackingCode,
  type SnippetKind,
} from '@/stellog/setup-copy';
import { useProjectView } from '../useProjectView';

type Property = { id: string; name: string; domain: string | null };
type KeyRow = { id: string; keyPrefix: string; revokedAt: string | null; createdAt: string };

export function ProjectSetupPage({ projectId }: { projectId: string }) {
  const { get, useQuery } = useApi();
  const { publicUrl } = useConfig();
  const projectQuery = useProjectView(projectId);
  const project = projectQuery.data;
  const sites = project?.sites ?? [];
  const apis = project?.apis ?? [];
  const siteIds = sites.map(site => site.id).join(',');
  const apiIds = apis.map(api => api.id).join(',');

  const siteStatus = useQuery({
    queryKey: ['setup-status', 'site', siteIds],
    enabled: sites.length > 0,
    queryFn: () =>
      Promise.all(
        sites.map(site => get(`/websites/${site.id}/setup-status`, { kind: 'site' })),
      ) as Promise<Array<{ lastAt: string | null }>>,
  });
  const apiStatus = useQuery({
    queryKey: ['setup-status', 'api', apiIds],
    enabled: apis.length > 0,
    queryFn: () =>
      Promise.all(
        apis.map(api => get(`/websites/${api.id}/setup-status`, { kind: 'api' })),
      ) as Promise<Array<{ lastAt: string | null }>>,
  });

  const sitesReady = !project || sites.length === 0 || siteStatus.isFetched;
  const apisReady = !project || apis.length === 0 || apiStatus.isFetched;
  const ready = !!project && sitesReady && apisReady;
  const siteLive = (siteStatus.data ?? []).some(row => row.lastAt);
  const apiLive = (apiStatus.data ?? []).some(row => row.lastAt);
  const subtitle = ready
    ? setupSubtitle({
        hasSite: sites.length > 0,
        hasApi: apis.length > 0,
        siteLive,
        apiLive,
      })
    : 'Install the snippet and connect the API.';
  const origin =
    typeof window === 'undefined'
      ? snippetOrigin(false, publicUrl, publicUrl || 'https://stellog-eta.vercel.app')
      : snippetOrigin(false, publicUrl, window.location.origin);

  return (
    <PageBody>
      <Column margin="2" gap="4">
        <header className="stellog-setup-head">
          <h1>Setup</h1>
          <p>{subtitle}</p>
        </header>
        {projectQuery.isLoading && <p className="stellog-setup-note">Loading setup.</p>}
        {projectQuery.error && <p className="stellog-setup-note">This project could not be loaded.</p>}
        {project && (
          <>
            <WebsiteCard
              sites={sites}
              last={siteStatus.data ?? []}
              ready={sitesReady}
              origin={origin}
            />
            <ApiCard
              apis={apis}
              last={apiStatus.data ?? []}
              ready={apisReady}
              demo={false}
              origin={origin}
              projectName={project.name}
              onSent={() => apiStatus.refetch()}
            />
          </>
        )}
      </Column>
    </PageBody>
  );
}

function WebsiteCard({
  sites,
  last,
  ready,
  origin,
}: {
  sites: Property[];
  last: Array<{ lastAt: string | null }>;
  ready: boolean;
  origin: string;
}) {
  const first = sites[0];
  const rest = sites.slice(1);
  return (
    <section className="stellog-card stellog-setup-card">
      <header>
        <h2>Website</h2>
        <StatusPill at={first ? last[0]?.lastAt ?? null : null} ready={ready} />
      </header>
      {!first && <p className="stellog-setup-note">Add a website to install the snippet.</p>}
      {first && (
            <SiteRows site={first} origin={origin} />
      )}
      {rest.length > 0 && (
        <details className="stellog-setup-more">
          <summary>
            {rest.length} more {rest.length === 1 ? 'website' : 'websites'}
          </summary>
          {rest.map((site) => (
            <SiteRows
              key={site.id}
              site={site}
              origin={origin}
            />
          ))}
        </details>
      )}
    </section>
  );
}

function SiteRows({
  site,
  origin,
}: {
  site: Property;
  origin: string;
}) {
  const [kind, setKind] = useState<SnippetKind>('html');
  const websiteId = site.id;
  return (
    <div className="stellog-setup-block">
      <div className="stellog-setup-row">
        <div>
          <h3>{site.name}</h3>
          {site.domain && <p>{site.domain}</p>}
        </div>
        {site.domain && (
          <a className="stellog-pill" href={`https://${site.domain}`} target="_blank" rel="noreferrer">
            <OpenIcon />
            Open site
          </a>
        )}
      </div>
      <div className="stellog-setup-row">
        <div>
          <h3>Tracking snippet</h3>
          <p>Paste it before the closing head tag on every page.</p>
        </div>
        <Pills
          value={kind}
          options={[
            { id: 'html', label: 'HTML' },
            { id: 'next', label: 'Next.js' },
            { id: 'react', label: 'React' },
          ]}
          onChange={setKind}
        />
      </div>
      <CodeBlock text={trackingCode(kind, origin, websiteId)} />
    </div>
  );
}

function ApiCard({
  apis,
  last,
  ready,
  demo,
  origin,
  projectName,
  onSent,
}: {
  apis: Property[];
  last: Array<{ lastAt: string | null }>;
  ready: boolean;
  demo: boolean;
  origin: string;
  projectName: string;
  onSent: () => void;
}) {
  const first = apis[0];
  const rest = apis.slice(1);
  return (
    <section className="stellog-card stellog-setup-card">
      <header>
        <h2>API</h2>
        <StatusPill at={first ? last[0]?.lastAt ?? null : null} ready={ready} />
      </header>
      {!first && <p className="stellog-setup-note">Add an API to connect ingest.</p>}
      {first && (
        <ApiRows
          api={first}
          demo={demo}
          origin={origin}
          projectName={projectName}
          onSent={onSent}
        />
      )}
      {rest.length > 0 && (
        <details className="stellog-setup-more">
          <summary>
            {rest.length} more {rest.length === 1 ? 'API' : 'APIs'}
          </summary>
          {rest.map(api => (
            <ApiHost key={api.id} api={api} onSent={onSent} />
          ))}
        </details>
      )}
    </section>
  );
}

function ApiHost({ api, onSent }: { api: Property; onSent: () => void }) {
  return (
    <div className="stellog-setup-row">
      <div>
        <h3>{api.name}</h3>
        {api.domain && <p>{api.domain}</p>}
      </div>
      <SendTest apiId={api.id} onSent={onSent} />
    </div>
  );
}

function ApiRows({
  api,
  demo,
  origin,
  projectName,
  onSent,
}: {
  api: Property;
  demo: boolean;
  origin: string;
  projectName: string;
  onSent: () => void;
}) {
  const { get, post, useQuery } = useApi();
  const { toast } = useToast();
  const [tab, setTab] = useState<'curl' | 'node'>('curl');
  const [now] = useState(() => Date.now());
  const [rotation, setRotation] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [freshKey, setFreshKey] = useState<{ id: string; keyPrefix: string } | null>(null);
  const [creating, setCreating] = useState(false);

  const keysQuery = useQuery({
    queryKey: ['ingest-keys', api.id],
    queryFn: () => get(`/websites/${api.id}/ingest-keys`) as Promise<KeyRow[]>,
    enabled: !demo,
  });
  const listed = (keysQuery.data ?? [])
    .filter(key => !key.revokedAt)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0];
  const key = freshKey ?? (listed ? { id: listed.id, keyPrefix: listed.keyPrefix } : null);
  const token = demo ? sampleKey(rotation) : freshToken;
  const masked = token ? maskKey(token) : key ? maskPrefix(key.keyPrefix) : '';
  const visible = token ? (revealed ? token : masked) : revealed && key ? key.keyPrefix : masked;
  const keysReady = demo || keysQuery.isFetched;

  const rotate = async () => {
    if (demo) {
      setRotation(value => value + 1);
      setRevealed(true);
      toast('Ingest key rotated. Copy the new key now.');
      return;
    }
    if (!key) return;
    try {
      const created = await post(`/websites/${api.id}/ingest-keys/${key.id}/rotate`, {});
      setFreshKey({ id: created.id, keyPrefix: created.keyPrefix ?? created.prefix });
      setFreshToken(created.token);
      setRevealed(true);
      toast('Ingest key rotated. Copy the new key now.');
      await keysQuery.refetch();
    } catch (error) {
      toast(error instanceof Error && error.message ? error.message : 'The key could not be rotated.');
    }
  };

  const create = async () => {
    setCreating(true);
    try {
      const created = await post(`/websites/${api.id}/ingest-keys`, { name: 'Ingest' });
      setFreshKey({ id: created.id, keyPrefix: created.keyPrefix ?? created.prefix });
      setFreshToken(created.token);
      setRevealed(true);
      toast('Ingest key created. Copy it now.');
      await keysQuery.refetch();
    } catch (error) {
      toast(error instanceof Error && error.message ? error.message : 'The key could not be created.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <ApiHost api={api} onSent={onSent} />
      <div className="stellog-setup-row">
        <div>
          <h3>Ingest key</h3>
          <p>Use it to send requests from {projectName} to Stellog. Keep it private.</p>
        </div>
        {keysReady && !key && !demo && (
          <button type="button" className="stellog-pill" onClick={() => void create()} disabled={creating}>
            Create key
          </button>
        )}
        {keysReady && (demo || key) && (
          <div className="stellog-setup-key">
            <div className="stellog-setup-key-line">
              <code>{visible}</code>
              <button type="button" className="stellog-pill" onClick={() => setRevealed(value => !value)}>
                {revealed ? 'Hide' : 'Reveal'}
              </button>
              <CopyButton text={token ?? key?.keyPrefix ?? ''} />
            </div>
            <DialogTrigger>
              <button type="button" className="stellog-pill">
                Rotate
              </button>
              <Modal>
                <Dialog title="Rotate ingest key" style={{ width: 420 }}>
                  {({ close }) => (
                    <Column gap="4">
                      <Text>The current key stops working. The new key is shown once.</Text>
                      <Row justifyContent="flex-end" gap="2">
                        <Button onPress={close}>Cancel</Button>
                        <Button
                          variant="primary"
                          onPress={() => {
                            close();
                            void rotate();
                          }}
                        >
                          Rotate key
                        </Button>
                      </Row>
                    </Column>
                  )}
                </Dialog>
              </Modal>
            </DialogTrigger>
          </div>
        )}
      </div>
      <div className="stellog-setup-row">
        <div>
          <h3>Example request</h3>
          <p>Send one event per API call.</p>
        </div>
        <Pills
          value={tab}
          options={[
            { id: 'curl', label: 'curl' },
            { id: 'node', label: 'Node' },
          ]}
          onChange={setTab}
        />
      </div>
      <CodeBlock text={now ? exampleRequest(tab, origin, api.name, now) : ''} />
    </>
  );
}

function SendTest({ apiId, onSent }: { apiId: string; onSent: () => void }) {
  const { post } = useApi();
  const { toast } = useToast();
  const [sending, setSending] = useState(false);
  return (
    <button
      type="button"
      className="stellog-pill"
      disabled={sending}
      onClick={() => {
        setSending(true);
        void post(`/websites/${apiId}/test-event`, {})
          .then(() => {
            toast('Test event sent.');
            onSent();
          })
          .catch(error => {
            toast(error instanceof Error && error.message ? error.message : 'The test event could not be sent.');
          })
          .finally(() => setSending(false));
      }}
    >
      <OpenIcon />
      Send test event
    </button>
  );
}

function StatusPill({ at, ready }: { at: string | null; ready: boolean }) {
  if (!ready) return <span className="stellog-setup-status is-idle">Checking</span>;
  if (!at) return <span className="stellog-setup-status is-idle">No data yet</span>;
  return (
    <span className="stellog-setup-status">
      <i />
      Receiving data · {relativeTime(new Date(at))}
    </span>
  );
}

function Pills<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (id: T) => void;
}) {
  return (
    <div className="stellog-setup-pills">
      {options.map(option => (
        <button
          key={option.id}
          type="button"
          className={option.id === value ? 'stellog-pill is-on' : 'stellog-pill'}
          aria-pressed={option.id === value}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function CodeBlock({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="stellog-code">
      <button
        type="button"
        className="stellog-pill"
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        <CopyIcon />
        {copied ? 'Copied' : 'Copy'}
      </button>
      <pre suppressHydrationWarning>{text}</pre>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="stellog-pill"
      onClick={() => {
        if (!text) return;
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      <CopyIcon />
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function OpenIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <rect x="1.5" y="1.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <rect x="4" y="3.5" width="6" height="6.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 3.5V2.2a.7.7 0 0 0-.7-.7H2.7a.7.7 0 0 0-.7.7v4.6a.7.7 0 0 0 .7.7H4" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}
