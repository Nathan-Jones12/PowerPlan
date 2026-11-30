'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { api, ApiError, type Me } from './api';

type State =
  { status: 'loading' } | { status: 'ready'; me: Me } | { status: 'error'; message: string };

/**
 * Loads the signed-in user. A 401 (expired or deleted session) sends the user to /login and
 * comes back here afterwards; the API also clears the stale cookie, so there's no redirect loop.
 */
export function useMe() {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<State>({ status: 'loading' });

  const load = useCallback(async () => {
    try {
      setState({ status: 'ready', me: await api<Me>('/api/me') });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      setState({
        status: 'error',
        message: e instanceof ApiError ? e.message : 'Could not load your account.',
      });
    }
  }, [router, pathname]);

  useEffect(() => {
    // Fetching on mount is the point of this hook; the state updates happen after the await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return { ...state, reload: load };
}
