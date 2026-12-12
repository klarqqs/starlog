import { getApiUrl } from '@/lib/api-url';
import { getClientAuthToken, removeClientAuthToken } from '@/lib/client';
import { setUser } from '@/store/app';

/** Leave immediately. The session end request continues after the page changes. */
export function signOut() {
  const token = getClientAuthToken();
  const login = `${process.env.basePath || ''}/login`;

  if (token) {
    try {
      void fetch(getApiUrl('/auth/logout'), {
        method: 'POST',
        keepalive: true,
        cache: 'no-cache',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: '{}',
      });
    } catch {
      // The local session still ends below.
    }
  }

  removeClientAuthToken();
  setUser(null);
  window.location.replace(login);
}
