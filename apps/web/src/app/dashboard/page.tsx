'use client';

import { AppHeader } from '@/components/AppHeader';
import { Disclaimer } from '@/components/Disclaimer';
import { useMe } from '@/lib/useMe';

export default function DashboardPage() {
  const me = useMe();

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
        {me.status === 'loading' && <p className="text-muted">Loading…</p>}
        {me.status === 'error' && (
          <p role="alert" className="text-danger">
            {me.message}
          </p>
        )}
        {me.status === 'ready' && (
          <>
            <h1 className="text-3xl font-bold tracking-tight">
              Welcome{me.me.user.displayName ? `, ${me.me.user.displayName}` : ''}
            </h1>
            {me.me.profile ? (
              <p className="text-muted">Your plans will show up here.</p>
            ) : (
              <section className="rounded-xl border border-line p-6">
                <h2 className="text-lg font-semibold">Set up your profile</h2>
                <p className="mt-1 text-muted">
                  Tell us your goal, where you train, your equipment and any limitations, and
                  PowerPlan will narrow the exercise library to what fits you.
                </p>
                <p className="mt-4 text-sm text-muted">The questionnaire arrives on Day 4.</p>
              </section>
            )}
            <Disclaimer className="border-t border-line pt-6" />
          </>
        )}
      </main>
    </>
  );
}
