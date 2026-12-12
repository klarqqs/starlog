import { describe, expect, test } from 'vitest';
import {
  exampleRequest,
  maskKey,
  maskPrefix,
  relativeTime,
  sampleKey,
  sampleWebsiteId,
  setupSubtitle,
  snippetOrigin,
  trackerOrigin,
  trackingCode,
} from './setup-copy';

describe('setup copy', () => {
  test('uses the public origin, and localhost only on a local page', () => {
    expect(trackerOrigin('https://stellog.example', 'http://127.0.0.1:3000')).toBe(
      'https://stellog.example',
    );
    expect(trackerOrigin('http://127.0.0.1:3000', 'http://127.0.0.1:3000')).toBe(
      'http://127.0.0.1:3000',
    );
    expect(trackerOrigin('', 'http://localhost:3000')).toBe('http://localhost:3000');
    expect(trackerOrigin('http://localhost:3000', 'https://app.example')).toBe(
      'https://app.example',
    );
  });

  test('demo snippets use a sample host and a sample website id', () => {
    const origin = snippetOrigin(true, 'http://127.0.0.1:3000', 'http://127.0.0.1:3000');
    const id = sampleWebsiteId(0);
    const html = trackingCode('html', origin, id);
    expect(origin).toBe('https://your-stellog-host');
    expect(html).toContain('https://your-stellog-host/s/1.js');
    expect(html).toContain(id);
    expect(html).not.toContain('127.0.0.1');
    expect(html).not.toContain('localhost');
    expect(sampleWebsiteId(1)).not.toBe(id);
  });

  test('masks a key as its prefix and last four characters', () => {
    expect(maskKey(sampleKey(0))).toBe('sk_live_••••••••••••a91f');
    expect(maskPrefix('stk_abcd1234')).toBe('stk_abcd1234••••••••••••');
    expect(sampleKey(0)).not.toMatch(/^stk_/);
  });

  test('names what is missing, and the live line when both are sending', () => {
    expect(
      setupSubtitle({ hasSite: true, hasApi: true, siteLive: true, apiLive: true }),
    ).toBe('Install the snippet and connect the API. Both are sending data.');
    expect(
      setupSubtitle({ hasSite: true, hasApi: true, siteLive: false, apiLive: true }),
    ).toBe('Install the snippet and connect the API. Missing website data.');
    expect(
      setupSubtitle({ hasSite: false, hasApi: false, siteLive: false, apiLive: false }),
    ).toBe('Install the snippet and connect the API. Missing a website and an API.');
  });

  test('formats a recent event and posts the example to the traces endpoint', () => {
    const now = new Date('2026-11-19T08:00:00.000Z');
    expect(relativeTime(new Date('2026-11-19T07:58:00.000Z'), now)).toBe('2 min ago');
    expect(relativeTime(new Date('2026-11-19T07:59:49.000Z'), now)).toBe('11 sec ago');
    const curl = exampleRequest('curl', 'https://your-stellog-host', 'Blink', now.getTime());
    expect(curl).toContain('https://your-stellog-host/v1/traces');
    expect(curl).toContain('$STELLOG_KEY');
    expect(curl).toContain('"stringValue":"Blink"');
    expect(curl).not.toContain('sk_live_');
    expect(exampleRequest('node', 'https://your-stellog-host', 'Blink', now.getTime())).toContain(
      'process.env.STELLOG_KEY',
    );
  });
});
