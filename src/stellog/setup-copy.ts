import { TRACKER_INTEGRITY, trackerSrc, trackingSnippet } from './tracker-pin';

/** Shown in demo mode so the snippet never points at a real install. */
export const SAMPLE_ORIGIN = 'https://your-stellog-host';

/** Clearly fake website ids. The same index always returns the same sample. */
const SAMPLE_WEBSITE_IDS = [
  '21500409-0000-4000-8000-e7794f0c0001',
  '21500409-0000-4000-8000-e7794f0c0002',
  '21500409-0000-4000-8000-e7794f0c0003',
];

/** Clearly fake keys. The prefix is not the real `stk_` prefix. */
const SAMPLE_KEYS = ['sk_live_samplekeynotreala91f', 'sk_live_rotatedsamplekeyb7c2'];

export function sampleWebsiteId(index: number) {
  return (
    SAMPLE_WEBSITE_IDS[index] ??
    `21500409-0000-4000-8000-e7794f0c${String(index + 1).padStart(4, '0')}`
  );
}

export function sampleKey(rotation = 0) {
  return SAMPLE_KEYS[Math.abs(rotation) % SAMPLE_KEYS.length];
}

function isLocalOrigin(origin: string) {
  try {
    const host = new URL(origin).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

/**
 * Prefer the configured public origin. Localhost is used only when this
 * process is actually being opened on the local machine.
 */
export function trackerOrigin(publicUrl: string | undefined, pageOrigin: string) {
  const configured = (publicUrl ?? '').trim().replace(/\/$/, '');
  const page = pageOrigin.replace(/\/$/, '');
  if (configured && !isLocalOrigin(configured)) return configured;
  if (isLocalOrigin(page)) return configured || page;
  return page;
}

export function snippetOrigin(demo: boolean, publicUrl: string | undefined, pageOrigin: string) {
  return demo ? SAMPLE_ORIGIN : trackerOrigin(publicUrl, pageOrigin);
}

/** Prefix, a masked middle, and the last four characters. */
export function maskKey(token: string) {
  const head = token.slice(0, Math.min(8, token.length));
  const tail = token.length > 8 ? token.slice(-4) : '';
  return `${head}••••••••••••${tail}`;
}

/** Stored prefix only. The rest of the secret is not recoverable. */
export function maskPrefix(prefix: string) {
  return `${prefix}••••••••••••`;
}

export function relativeTime(at: Date, now = new Date()) {
  const seconds = Math.round((now.getTime() - at.getTime()) / 1000);
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds} sec ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

export function setupSubtitle(input: {
  hasSite: boolean;
  hasApi: boolean;
  siteLive: boolean;
  apiLive: boolean;
}) {
  if (input.hasSite && input.hasApi && input.siteLive && input.apiLive) {
    return 'Install the snippet and connect the API. Both are sending data.';
  }
  const missing: string[] = [];
  if (!input.hasSite) missing.push('a website');
  else if (!input.siteLive) missing.push('website data');
  if (!input.hasApi) missing.push('an API');
  else if (!input.apiLive) missing.push('API data');
  return `Install the snippet and connect the API. Missing ${missing.join(' and ')}.`;
}

export type SnippetKind = 'html' | 'next' | 'react';

export function trackingCode(kind: SnippetKind, origin: string, websiteId: string) {
  const src = trackerSrc(origin);
  if (kind === 'html') return trackingSnippet(src, TRACKER_INTEGRITY, websiteId);
  if (kind === 'next') {
    return [
      `import Script from "next/script";`,
      ``,
      `<Script`,
      `  src="${src}"`,
      `  integrity="${TRACKER_INTEGRITY}"`,
      `  crossOrigin="anonymous"`,
      `  data-website-id="${websiteId}"`,
      `  strategy="afterInteractive"`,
      `/>`,
    ].join('\n');
  }
  return [
    `useEffect(() => {`,
    `  const script = document.createElement("script");`,
    `  script.defer = true;`,
    `  script.src = "${src}";`,
    `  script.integrity = "${TRACKER_INTEGRITY}";`,
    `  script.crossOrigin = "anonymous";`,
    `  script.dataset.websiteId = "${websiteId}";`,
    `  document.head.appendChild(script);`,
    `}, []);`,
  ].join('\n');
}

function tracePayload(service: string, now: number) {
  const end = BigInt(now) * 1_000_000n;
  const start = end - 42_000_000n;
  return {
    resourceSpans: [
      {
        resource: {
          attributes: [{ key: 'service.name', value: { stringValue: service } }],
        },
        scopeSpans: [
          {
            spans: [
              {
                startTimeUnixNano: start.toString(),
                endTimeUnixNano: end.toString(),
                attributes: [
                  { key: 'http.route', value: { stringValue: '/payments/{id}' } },
                  { key: 'http.response.status_code', value: { intValue: 200 } },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

export function exampleRequest(kind: 'curl' | 'node', origin: string, service: string, now: number) {
  const payload = tracePayload(service, now);
  if (kind === 'curl') {
    return [
      `curl -X POST ${origin}/v1/traces \\`,
      `  -H "Authorization: Bearer $STELLOG_KEY" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '${JSON.stringify(payload)}'`,
    ].join('\n');
  }
  return [
    `await fetch("${origin}/v1/traces", {`,
    `  method: "POST",`,
    `  headers: {`,
    `    Authorization: "Bearer " + process.env.STELLOG_KEY,`,
    `    "Content-Type": "application/json",`,
    `  },`,
    `  body: JSON.stringify(${JSON.stringify(payload)}),`,
    `});`,
  ].join('\n');
}
