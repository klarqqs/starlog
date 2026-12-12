import { POST as login } from '@/app/api/auth/login/route';

/** Public demo entrance. Signs in the operator account and opens Overview. */
export async function GET() {
  const username = process.env.STELLOG_DEMO_USERNAME;
  const password = process.env.STELLOG_DEMO_PASSWORD;
  if (!username || !password) {
    return new Response('The live demo could not be opened.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const response = await login(
    new Request('https://stellog.app/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  );
  const body = await response.json().catch(() => null);
  const token = body && typeof body.token === 'string' ? body.token : '';
  if (!response.ok || !token) {
    return new Response('The live demo could not be opened.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  const stored = JSON.stringify(JSON.stringify(token));
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Opening Stellog</title></head><body><script>
try {
  localStorage.setItem('umami.auth', ${stored});
  localStorage.setItem('stellog.landing', '/admin/overview');
} catch (e) {}
location.replace('/admin/overview');
</script></body></html>`;

  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}
