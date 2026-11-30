'use client';

import { useEffect, useState } from 'react';
import { api, ApiError, type Health } from '@/lib/api';

type State = { kind: 'loading' } | { kind: 'ok' } | { kind: 'error'; message: string };

/** Small live indicator showing that the web app can reach the API and database. */
export function ApiStatus() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    api<Health>('/api/health')
      .then((h) => {
        if (cancelled) return;
        setState(h.db === 'up' ? { kind: 'ok' } : { kind: 'error', message: 'Database is down' });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const message =
          e instanceof ApiError && e.status === 503 ? 'Database is down' : 'API unreachable';
        setState({ kind: 'error', message });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dot =
    state.kind === 'ok' ? 'bg-emerald-500' : state.kind === 'error' ? 'bg-red-500' : 'bg-zinc-400';
  const label =
    state.kind === 'ok' ? 'All systems up' : state.kind === 'error' ? state.message : 'Checking…';

  return (
    <p role="status" className="inline-flex items-center gap-2 text-sm text-muted">
      <span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </p>
  );
}
