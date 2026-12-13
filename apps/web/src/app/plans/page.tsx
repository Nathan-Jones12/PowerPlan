'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import {
  api,
  ApiError,
  post,
  type GoalKey,
  type Plan,
  type PlanSummary,
  type PlanTemplate,
} from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { useResetOnHide } from '@/lib/useResetOnHide';
import { GOAL_LABELS } from '@/lib/questionnaire';
import { TEMPLATES } from '@/lib/plans';
import { AppHeader } from '@/components/AppHeader';
import { Button } from '@/components/ui/Button';
import { Choice } from '@/components/ui/Choice';
import { Field } from '@/components/ui/Field';
import { FormError } from '@/components/ui/FormError';

function PlanCard({ plan }: { plan: PlanSummary }) {
  return (
    <li className="rounded-xl border border-line transition hover:border-accent hover:shadow-md has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-accent/40">
      <Link href={`/plans/${plan.id}`} className="flex flex-col gap-1 p-5 outline-none">
        <span className="flex items-center gap-2">
          <span className="font-semibold">{plan.name}</span>
          {plan.isActive && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">
              Active
            </span>
          )}
        </span>
        <span className="text-sm text-muted">
          {plan.goalLabel} · {plan.dayCount} day{plan.dayCount === 1 ? '' : 's'} ·{' '}
          {plan.exerciseCount} exercise{plan.exerciseCount === 1 ? '' : 's'}
        </span>
      </Link>
    </li>
  );
}

function NewPlanForm({ defaultGoal }: { defaultGoal: GoalKey }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<PlanTemplate>('full_body');
  const [goal, setGoal] = useState<GoalKey>(defaultGoal);
  const [busy, setBusy] = useState(false);

  // Next keeps this page alive after router.push to the new plan; start fresh when it's shown again.
  useResetOnHide(() => {
    setBusy(false);
    setName('');
  });
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const label = TEMPLATES.find((t) => t.key === template)!.label;
      const res = await post<{ plan: Plan }>('/api/plans', {
        name: name.trim() || (template === 'blank' ? 'My plan' : `${label} plan`),
        template,
        goal,
      });
      router.push(`/plans/${res.plan.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not create the plan.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 rounded-xl border border-line p-5">
      <h2 className="text-lg font-semibold">New plan</h2>
      <FormError message={error} />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">Start from</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {TEMPLATES.map((t) => (
            <Choice
              key={t.key}
              type="radio"
              name="template"
              checked={template === t.key}
              onChange={() => setTemplate(t.key)}
              label={t.label}
              hint={t.hint}
            />
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Name"
          name="name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          placeholder={
            template === 'blank'
              ? 'My plan'
              : `${TEMPLATES.find((t) => t.key === template)!.label} plan`
          }
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="goal" className="text-sm font-medium">
            Goal
          </label>
          <select
            id="goal"
            value={goal}
            onChange={(e) => setGoal(e.target.value as GoalKey)}
            aria-describedby="goal-hint"
            className="h-11 rounded-lg border border-line bg-background px-3 text-base"
          >
            {(Object.keys(GOAL_LABELS) as GoalKey[]).map((g) => (
              <option key={g} value={g}>
                {GOAL_LABELS[g]}
              </option>
            ))}
          </select>
          <p id="goal-hint" className="text-xs text-muted">
            Sets, reps and rest are filled in from this goal.
          </p>
        </div>
      </div>
      <Button type="submit" busy={busy} className="self-start">
        {busy ? 'Creating…' : 'Create plan'}
      </Button>
    </form>
  );
}

export default function PlansPage() {
  const me = useMe();
  const profile = me.status === 'ready' ? me.me.profile : null;
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ plans: PlanSummary[] }>('/api/plans')
      .then((r) => setPlans(r.plans))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) return; // useMe redirects
        setError(e instanceof ApiError ? e.message : 'Could not load your plans.');
      });
  }, []);

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 sm:px-8 py-10">
        <h1 className="title-band text-3xl font-extrabold tracking-wide">Your plans</h1>

        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        {!plans && !error && <p className="text-muted">Loading…</p>}
        {plans && plans.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2">
            {plans.map((p) => (
              <PlanCard key={p.id} plan={p} />
            ))}
          </ul>
        )}
        {plans && plans.length === 0 && (
          <p className="text-muted">No plans yet. Start one below.</p>
        )}

        {me.status === 'ready' &&
          (profile ? (
            <NewPlanForm defaultGoal={profile.goal} />
          ) : (
            <section className="rounded-xl border border-line p-6">
              <h2 className="text-lg font-semibold">Set up your profile first</h2>
              <p className="mt-1 text-muted">
                Plans use your goal, equipment and limitations to pick exercises and numbers.
              </p>
              <Link
                href="/onboarding"
                className="mt-4 inline-flex h-11 items-center rounded-lg bg-accent px-5 font-display text-lg font-bold uppercase tracking-wide text-on-accent transition hover:brightness-110 hover:shadow-md hover:shadow-accent/30"
              >
                Start the questionnaire
              </Link>
            </section>
          ))}
      </main>
    </>
  );
}
