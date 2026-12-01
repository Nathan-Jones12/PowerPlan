'use client';

import Link from 'next/link';
import { AppHeader } from '@/components/AppHeader';
import { ProfileSummary } from '@/components/ProfileSummary';
import { Disclaimer } from '@/components/Disclaimer';
import { ProgressSection } from '@/components/progress/ProgressSection';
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
              <>
                <ProfileSummary profile={me.me.profile} />
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/workout"
                    className="inline-flex h-11 items-center self-start rounded-lg bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Start a workout
                  </Link>
                  <Link
                    href="/plans"
                    className="inline-flex h-11 items-center self-start rounded-lg border border-line px-5 text-sm font-semibold hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Your plans
                  </Link>
                  <Link
                    href="/library"
                    className="inline-flex h-11 items-center self-start rounded-lg border border-line px-5 text-sm font-semibold hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Browse exercises for you
                  </Link>
                </div>
                <ProgressSection
                  units={me.me.profile.units}
                  daysPerWeek={me.me.profile.daysPerWeek}
                />
              </>
            ) : (
              <section className="rounded-xl border border-line p-6">
                <h2 className="text-lg font-semibold">Set up your profile</h2>
                <p className="mt-1 text-muted">
                  Tell us your goal, where you train, your equipment and any limitations, and
                  PowerPlan will narrow the exercise library to what fits you. It takes about two
                  minutes.
                </p>
                <Link
                  href="/onboarding"
                  className="mt-4 inline-flex h-11 items-center rounded-lg bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Start the questionnaire
                </Link>
              </section>
            )}
            <Disclaimer className="border-t border-line pt-6" />
          </>
        )}
      </main>
    </>
  );
}
