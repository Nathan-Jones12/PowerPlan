'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  api,
  ApiError,
  post,
  type Plan,
  type PlanSummary,
  type SessionDetail,
  type SessionSummary,
} from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { useResetOnHide } from '@/lib/useResetOnHide';
import { prescriptionSummary } from '@/lib/plans';
import { AppHeader } from '@/components/AppHeader';
import { Button } from '@/components/ui/Button';
import { FormError } from '@/components/ui/FormError';

const dateFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/**
 * The first day with exercises after the one trained last time (wrapping round), or the first
 * day with exercises. Empty days are skipped: they can't be started.
 */
function suggestedDay(plan: Plan, sessions: SessionSummary[]) {
  const n = plan.days.length;
  const last = sessions.find((s) => s.endedAt && plan.days.some((d) => d.id === s.planDayId));
  const from = last ? plan.days.findIndex((d) => d.id === last.planDayId) + 1 : 0;
  for (let k = 0; k < n; k++) {
    const day = plan.days[(from + k) % n];
    if (day.exercises.length) return day.id;
  }
  return undefined;
}

export default function WorkoutPage() {
  const router = useRouter();
  useMe(); // sends signed-out users to /login
  const [plan, setPlan] = useState<Plan | null | undefined>(undefined);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);

  // Next keeps this page alive (React Activity) while a workout runs. Without this, coming back
  // would still show "starting" and every Start button would stay disabled.
  useResetOnHide(() => setStarting(null));

  useEffect(() => {
    (async () => {
      try {
        const [{ plans }, { sessions }] = await Promise.all([
          api<{ plans: PlanSummary[] }>('/api/plans'),
          api<{ sessions: SessionSummary[] }>('/api/sessions'),
        ]);
        setSessions(sessions);
        const active = plans.find((p) => p.isActive);
        setPlan(active ? (await api<{ plan: Plan }>(`/api/plans/${active.id}`)).plan : null);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return;
        setError(e instanceof ApiError ? e.message : 'Could not load your plan.');
        setPlan(null);
      }
    })();
  }, []);

  async function start(dayId: string) {
    setStarting(dayId);
    setError(null);
    try {
      const res = await post<SessionDetail>('/api/sessions', { planDayId: dayId });
      router.push(`/workout/${res.session.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start the workout.');
      setStarting(null);
    }
  }

  const open = sessions.find((s) => !s.endedAt);
  const suggested = plan ? suggestedDay(plan, sessions) : undefined;
  const finished = sessions.filter((s) => s.endedAt).slice(0, 10);

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 sm:px-8 py-10">
        <h1 className="title-band text-3xl font-extrabold tracking-wide">Workout</h1>
        <FormError message={error} />

        {open && (
          <section className="flex flex-wrap items-center gap-4 rounded-xl border border-accent bg-accent/5 p-5">
            <div className="flex-1">
              <h2 className="font-semibold">Workout in progress</h2>
              <p className="text-sm text-muted">
                {open.dayName ?? 'Workout'} · started {dateFormat.format(new Date(open.startedAt))}{' '}
                · {open.setCount} set{open.setCount === 1 ? '' : 's'} logged
              </p>
            </div>
            <Link
              href={`/workout/${open.id}`}
              className="inline-flex h-11 items-center rounded-lg bg-accent px-5 font-display text-lg font-bold uppercase tracking-wide text-on-accent transition hover:brightness-110 hover:shadow-md hover:shadow-accent/30"
            >
              Resume
            </Link>
          </section>
        )}

        {plan === undefined && <p className="text-muted">Loading…</p>}

        {plan === null && !error && (
          <section className="rounded-xl border border-line p-6">
            <h2 className="text-lg font-semibold">No active plan</h2>
            <p className="mt-1 text-muted">
              Build a plan and press “Activate plan” to work out with it.
            </p>
            <Link
              href="/plans"
              className="mt-4 inline-flex h-11 items-center rounded-lg bg-accent px-5 font-display text-lg font-bold uppercase tracking-wide text-on-accent transition hover:brightness-110 hover:shadow-md hover:shadow-accent/30"
            >
              Your plans
            </Link>
          </section>
        )}

        {plan && (
          <section aria-labelledby="days-heading" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="days-heading" className="text-xl font-semibold">
                {plan.name}
              </h2>
              <Link
                href={`/plans/${plan.id}`}
                className="text-sm font-medium text-accent hover:underline"
              >
                Edit plan
              </Link>
            </div>
            <ul className="flex flex-col gap-3">
              {plan.days.map((d) => (
                <li
                  key={d.id}
                  className={`flex flex-wrap items-center gap-4 rounded-xl border p-5 ${d.id === suggested ? 'border-accent' : 'border-line'}`}
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">
                      {d.name}
                      {d.id === suggested && (
                        <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">
                          Up next
                        </span>
                      )}
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      {d.exercises.length
                        ? d.exercises
                            .map((e) => `${e.exercise.name} (${prescriptionSummary(e)})`)
                            .join(' · ')
                        : 'No exercises yet'}
                    </p>
                  </div>
                  {d.exercises.length === 0 ? (
                    <Link
                      href={`/plans/${plan.id}`}
                      aria-label={`Add exercises to ${d.name}`}
                      className="inline-flex h-11 items-center rounded-lg border border-line px-5 font-display text-lg font-bold uppercase tracking-wide transition hover:border-accent hover:bg-accent/10 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      Add exercises
                    </Link>
                  ) : (
                    <Button
                      variant={d.id === suggested ? 'primary' : 'secondary'}
                      busy={starting === d.id}
                      disabled={starting !== null}
                      onClick={() => start(d.id)}
                      aria-label={`Start ${d.name}`}
                    >
                      Start
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {finished.length > 0 && (
          <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
            <h2 id="recent-heading" className="text-xl font-semibold">
              Recent workouts
            </h2>
            <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
              {finished.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/workout/${s.id}`}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 transition hover:bg-accent/10"
                  >
                    <span className="flex-1 font-medium">{s.dayName ?? 'Workout'}</span>
                    <span className="text-sm text-muted">
                      {dateFormat.format(new Date(s.startedAt))} · {s.setCount} sets
                      {s.effortRating ? ` · effort ${s.effortRating}/10` : ''}
                      {s.painCount
                        ? ` · ${s.painCount} pain report${s.painCount === 1 ? '' : 's'}`
                        : ''}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
