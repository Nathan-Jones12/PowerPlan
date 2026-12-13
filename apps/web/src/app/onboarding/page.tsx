'use client';

import { useEffect, useState } from 'react';
import { api, ApiError, type Equipment, type Goal, type Limitation } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { AppHeader } from '@/components/AppHeader';
import { Questionnaire } from '@/components/onboarding/Questionnaire';

type Lists = { goals: Goal[]; equipment: Equipment[]; limitations: Limitation[] };

/** First-time profile setup, and the profile edit page once a profile exists. */
export default function OnboardingPage() {
  const me = useMe();
  const [lists, setLists] = useState<Lists | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ goals: Goal[] }>('/api/goals'),
      api<{ equipment: Equipment[] }>('/api/equipment'),
      api<{ limitations: Limitation[] }>('/api/limitations'),
    ])
      .then(([g, e, l]) => {
        if (!cancelled)
          setLists({ goals: g.goals, equipment: e.equipment, limitations: l.limitations });
      })
      .catch((err) => {
        // A 401 is handled by useMe (redirect to login).
        if (!cancelled && !(err instanceof ApiError && err.status === 401))
          setError(err instanceof ApiError ? err.message : 'Could not load the questionnaire.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const message = error ?? (me.status === 'error' ? me.message : null);

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 sm:px-8 py-10">
        {message ? (
          <p role="alert" className="text-danger">
            {message}
          </p>
        ) : me.status === 'ready' && lists ? (
          <Questionnaire {...lists} initial={me.me.profile} />
        ) : (
          <p className="text-muted">Loading…</p>
        )}
      </main>
    </>
  );
}
