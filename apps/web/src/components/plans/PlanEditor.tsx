'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  api,
  ApiError,
  del,
  patch,
  post,
  put,
  type Alternative,
  type CheckFinding,
  type ExerciseCard,
  type GoalKey,
  type Plan,
  type PlanDay,
  type PlanExercise,
  type PlanCheck,
} from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { GOAL_LABELS } from '@/lib/questionnaire';
import { MAX_DAYS } from '@/lib/plans';
import { AppHeader } from '@/components/AppHeader';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FormError } from '@/components/ui/FormError';
import { CheckPanel } from './CheckPanel';
import { HealthNotice } from './HealthNotice';
import { ExercisePicker } from './ExercisePicker';
import { ExerciseRow } from './ExerciseRow';
import { SwapPicker } from './SwapPicker';

const smallButton =
  'inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-line px-3 font-display text-base font-bold uppercase tracking-wide transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40';
const smallButtonHover =
  'enabled:hover:border-accent enabled:hover:bg-accent/10 enabled:hover:text-accent';
const smallButtonDangerHover = 'enabled:hover:border-danger enabled:hover:bg-danger/10';

type Dialogs =
  { kind: 'add'; day: PlanDay } | { kind: 'swap'; day: PlanDay; item: PlanExercise } | null;

/** Renames a day or the plan in place. */
function RenameForm(props: {
  id: string;
  label: string;
  value: string;
  onSave: (name: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(props.value);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (!(await props.onSave(value.trim()))) setBusy(false);
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <label htmlFor={props.id} className="text-xs font-medium text-muted">
          {props.label}
        </label>
        <input
          id={props.id}
          value={value}
          autoFocus
          maxLength={80}
          required
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && props.onCancel()}
          className="h-10 rounded-lg border border-line bg-background px-3 text-base outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30"
        />
      </div>
      <Button type="submit" busy={busy} className="h-10 px-4">
        Save
      </Button>
      <Button type="button" variant="secondary" className="h-10 px-4" onClick={props.onCancel}>
        Cancel
      </Button>
    </form>
  );
}

export function PlanEditor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const me = useMe();
  const flagUnchecked = me.status === 'ready' && (me.me.profile?.limitations.length ?? 0) > 0;

  const [plan, setPlan] = useState<Plan | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [renaming, setRenaming] = useState<string | null>(null); // 'plan' or a day id
  const [check, setCheck] = useState<PlanCheck | null>(null);
  const [checkedPlan, setCheckedPlan] = useState<Plan | null>(null);
  const [activating, setActivating] = useState(false);
  const [riskOpen, setRiskOpen] = useState(false);

  // Edits run one after another, so a quick "move, move, rename" can't arrive out of order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // After a reorder React moves the row, and the browser drops focus; put it back.
  const focusAfter = useRef<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ plan: Plan }>(`/api/plans/${encodeURIComponent(id)}`)
      .then((r) => !cancelled && setPlan(r.plan))
      .catch((e) => {
        if (cancelled || (e instanceof ApiError && e.status === 401)) return;
        setLoadError(
          e instanceof ApiError && (e.status === 404 || e.status === 403)
            ? 'We could not find that plan.'
            : e instanceof ApiError
              ? e.message
              : 'Could not load this plan.',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Re-run the checker after every change (each change replaces `plan`). Only the newest
  // answer is kept, so a slow check can't overwrite a newer one.
  useEffect(() => {
    if (!plan) return;
    let cancelled = false;
    api<PlanCheck>(`/api/plans/${plan.id}/check`)
      .then((c) => {
        if (cancelled) return;
        setCheck(c);
        setCheckedPlan(plan);
      })
      .catch(() => {
        // The panel keeps the last result; the edit itself already reported any error.
      });
    return () => {
      cancelled = true;
    };
  }, [plan]);

  useLayoutEffect(() => {
    const ids = focusAfter.current;
    if (!ids) return;
    focusAfter.current = null;
    for (const elId of ids) {
      const el = document.getElementById(elId) as HTMLButtonElement | null;
      if (el && !el.disabled) return el.focus();
    }
  }, [plan]);

  /** Runs one change; the API answers with the whole plan. Resolves false if it failed. */
  const change = useCallback(
    (request: () => Promise<{ plan: Plan }>, message: string, focus?: string[]) => {
      const run = queue.current.then(async () => {
        setError(null);
        try {
          const res = await request();
          focusAfter.current = focus ?? null;
          setPlan(res.plan);
          setStatus(message);
          return true;
        } catch (e) {
          setError(e instanceof ApiError ? e.message : 'Could not save that change.');
          return false;
        }
      });
      queue.current = run;
      return run;
    },
    [],
  );

  if (loadError)
    return (
      <>
        <AppHeader />
        <main className="mx-auto w-full max-w-6xl px-4 sm:px-8 py-10">
          <p role="alert" className="text-danger">
            {loadError}
          </p>
          <Link href="/plans" className="mt-4 inline-block font-medium text-accent hover:underline">
            ← Your plans
          </Link>
        </main>
      </>
    );

  if (!plan)
    return (
      <>
        <AppHeader />
        <p className="mx-auto w-full max-w-6xl px-4 sm:px-8 py-10 text-muted">Loading…</p>
      </>
    );

  const planUrl = `/api/plans/${plan.id}`;
  const days = plan.days;
  const hasExercises = days.some((d) => d.exercises.length > 0);
  const minutes = new Map(check?.days.map((d) => [d.dayId, d.minutes]));

  async function setActive(active: boolean, acknowledgeRisk = false) {
    setActivating(true);
    const ok = await change(
      () =>
        active ? post(`${planUrl}/activate`, { acknowledgeRisk }) : post(`${planUrl}/deactivate`),
      active ? 'Plan activated' : 'Plan is no longer active',
    );
    setActivating(false);
    return ok;
  }

  /** With a doctor-related finding, the health notice comes first; it activates on OK. */
  function activate() {
    const empty = days.filter((d) => d.exercises.length === 0).map((d) => d.name);
    if (
      empty.length &&
      !window.confirm(
        `${empty.join(', ')} ${empty.length === 1 ? 'has' : 'have'} no exercises yet, so ${empty.length === 1 ? 'it' : 'they'} can’t be started as a workout. Activate the plan anyway?`,
      )
    )
      return;
    if (check?.needsRiskAcknowledgement) setRiskOpen(true);
    else void setActive(true);
  }

  /** "See swaps" on a limitation warning opens the swap dialog for that exercise. */
  function swapFor(finding: CheckFinding) {
    for (const day of days) {
      const item = day.exercises.find((e) => e.id === finding.planExerciseId);
      if (item) return setDialog({ kind: 'swap', day, item });
    }
  }

  async function deletePlan() {
    if (!plan || !window.confirm(`Delete “${plan.name}”? This can’t be undone.`)) return;
    try {
      await del(planUrl);
      router.push('/plans');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not delete the plan.');
    }
  }

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 sm:px-8 py-10">
        <Link href="/plans" className="text-sm font-medium text-accent hover:underline">
          ← Your plans
        </Link>

        <header className="flex flex-col gap-4">
          {renaming === 'plan' ? (
            <RenameForm
              id="plan-name"
              label="Plan name"
              value={plan.name}
              onCancel={() => setRenaming(null)}
              onSave={async (name) => {
                const ok = await change(() => put(planUrl, { name }), 'Plan renamed');
                if (ok) setRenaming(null);
                return ok;
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="title-band text-3xl font-extrabold tracking-wide">{plan.name}</h1>
              {plan.isActive && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">
                  Active
                </span>
              )}
              <button
                type="button"
                className={`${smallButton} ${smallButtonHover}`}
                onClick={() => setRenaming('plan')}
              >
                Rename
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="plan-goal" className="text-xs font-medium text-muted">
                Goal
              </label>
              <select
                id="plan-goal"
                value={plan.goal}
                aria-describedby="plan-goal-hint"
                onChange={(e) =>
                  void change(
                    () => put(planUrl, { goal: e.target.value }),
                    `Goal changed to ${GOAL_LABELS[e.target.value as GoalKey]}`,
                  )
                }
                className="h-10 rounded-lg border border-line bg-background px-3 text-base"
              >
                {(Object.keys(GOAL_LABELS) as GoalKey[]).map((g) => (
                  <option key={g} value={g}>
                    {GOAL_LABELS[g]}
                  </option>
                ))}
              </select>
            </div>
            <p id="plan-goal-hint" className="pb-2 text-sm text-muted">
              New exercises get sets, reps and rest for this goal. Ones already added keep theirs.
            </p>
            <Button variant="secondary" className="ml-auto h-10 text-danger" onClick={deletePlan}>
              Delete plan
            </Button>
          </div>
        </header>

        <FormError message={error} />
        <p aria-live="polite" className="sr-only">
          {status}
        </p>

        <CheckPanel
          check={check}
          stale={checkedPlan !== plan}
          isActive={plan.isActive}
          hasExercises={hasExercises}
          busy={activating}
          onActivate={activate}
          onDeactivate={() => void setActive(false)}
          onSwap={swapFor}
        />

        {days.length === 0 && (
          <p className="rounded-xl border border-line p-6 text-muted">
            This plan has no days yet. Add one to start picking exercises.
          </p>
        )}

        {days.map((day, d) => {
          const dayUrl = `/api/plan-days/${day.id}`;
          const headingId = `day-${day.id}`;
          return (
            <section
              key={day.id}
              aria-labelledby={headingId}
              className="flex flex-col gap-4 rounded-2xl border border-line p-5"
            >
              <div className="flex flex-wrap items-center gap-3">
                {renaming === day.id ? (
                  <RenameForm
                    id={`${day.id}-name`}
                    label="Day name"
                    value={day.name}
                    onCancel={() => setRenaming(null)}
                    onSave={async (name) => {
                      const ok = await change(() => patch(dayUrl, { name }), 'Day renamed');
                      if (ok) setRenaming(null);
                      return ok;
                    }}
                  />
                ) : (
                  <h2 id={headingId} className="flex-1 text-xl font-semibold">
                    <span className="text-muted">Day {d + 1}:</span> {day.name}
                    {(minutes.get(day.id) ?? 0) > 0 && (
                      <span className="ml-2 text-sm font-normal text-muted">
                        · about {minutes.get(day.id)} min
                      </span>
                    )}
                  </h2>
                )}
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={`Actions for ${day.name}`}
                >
                  <button
                    type="button"
                    id={`${day.id}-up`}
                    className={`${smallButton} ${smallButtonHover}`}
                    disabled={d === 0}
                    aria-label={`Move ${day.name} earlier`}
                    onClick={() =>
                      void change(
                        () => patch(dayUrl, { dayIndex: d - 1 }),
                        `${day.name} is now day ${d}`,
                        [`${day.id}-up`, `${day.id}-down`],
                      )
                    }
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    id={`${day.id}-down`}
                    className={`${smallButton} ${smallButtonHover}`}
                    disabled={d === days.length - 1}
                    aria-label={`Move ${day.name} later`}
                    onClick={() =>
                      void change(
                        () => patch(dayUrl, { dayIndex: d + 1 }),
                        `${day.name} is now day ${d + 2}`,
                        [`${day.id}-down`, `${day.id}-up`],
                      )
                    }
                  >
                    ↓
                  </button>
                  {renaming !== day.id && (
                    <button
                      type="button"
                      className={`${smallButton} ${smallButtonHover}`}
                      onClick={() => setRenaming(day.id)}
                    >
                      Rename
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${smallButton} ${smallButtonDangerHover} text-danger`}
                    aria-label={`Delete ${day.name}`}
                    onClick={() => {
                      const n = day.exercises.length;
                      const what = n ? ` and its ${n} exercise${n === 1 ? '' : 's'}` : '';
                      if (window.confirm(`Delete ${day.name}${what}?`))
                        void change(() => del(dayUrl), `${day.name} deleted`);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>

              {day.exercises.length > 0 ? (
                <ol className="flex flex-col gap-3">
                  {day.exercises.map((item, i) => {
                    const itemUrl = `/api/plan-exercises/${item.id}`;
                    return (
                      <ExerciseRow
                        key={item.id}
                        item={item}
                        index={i}
                        count={day.exercises.length}
                        flagUnchecked={flagUnchecked}
                        onSave={(changes, message) =>
                          change(() => patch(itemUrl, changes), message)
                        }
                        onMove={(to) =>
                          void change(
                            () => patch(itemUrl, { position: to }),
                            `${item.exercise.name} moved to position ${to + 1}`,
                            to < i
                              ? [`${item.id}-up`, `${item.id}-down`]
                              : [`${item.id}-down`, `${item.id}-up`],
                          )
                        }
                        onSwap={() => setDialog({ kind: 'swap', day, item })}
                        onRemove={() =>
                          void change(
                            () => del(itemUrl),
                            `${item.exercise.name} removed from ${day.name}`,
                            [`${day.id}-add`],
                          )
                        }
                      />
                    );
                  })}
                </ol>
              ) : (
                <p className="text-sm text-muted">No exercises yet.</p>
              )}

              <Button
                id={`${day.id}-add`}
                variant="secondary"
                className="self-start"
                onClick={() => setDialog({ kind: 'add', day })}
              >
                Add exercise
              </Button>
            </section>
          );
        })}

        <Button
          variant="secondary"
          className="self-start"
          disabled={days.length >= MAX_DAYS}
          onClick={() => void change(() => post(`${planUrl}/days`, {}), 'Day added')}
        >
          {days.length >= MAX_DAYS ? `Up to ${MAX_DAYS} days` : 'Add day'}
        </Button>
      </main>

      <Dialog open={riskOpen} onClose={() => setRiskOpen(false)} title="Before you start">
        <HealthNotice
          reasons={(check?.findings ?? []).filter((f) => f.severity === 'doctor')}
          busy={activating}
          onCancel={() => setRiskOpen(false)}
          onAccept={async () => {
            // Close either way: a failure shows its message on the page.
            await setActive(true, true);
            setRiskOpen(false);
          }}
        />
      </Dialog>

      <Dialog
        open={dialog?.kind === 'add'}
        onClose={() => setDialog(null)}
        title={dialog?.kind === 'add' ? `Add to ${dialog.day.name}` : 'Add exercise'}
      >
        {dialog?.kind === 'add' && (
          <ExercisePicker
            flagUnchecked={flagUnchecked}
            inDay={
              new Set(
                days.find((x) => x.id === dialog.day.id)?.exercises.map((e) => e.exercise.id) ?? [],
              )
            }
            onAdd={(ex: ExerciseCard) =>
              change(
                () => post(`/api/plan-days/${dialog.day.id}/exercises`, { exerciseId: ex.id }),
                `${ex.name} added to ${dialog.day.name}`,
              )
            }
          />
        )}
      </Dialog>

      <Dialog
        open={dialog?.kind === 'swap'}
        onClose={() => setDialog(null)}
        title={dialog?.kind === 'swap' ? `Swap ${dialog.item.exercise.name}` : 'Swap exercise'}
      >
        {dialog?.kind === 'swap' && (
          <SwapPicker
            exerciseId={dialog.item.exercise.id}
            dayId={dialog.day.id}
            flagUnchecked={flagUnchecked}
            onPick={async (alt: Alternative) => {
              const { item } = dialog;
              const ok = await change(
                () => patch(`/api/plan-exercises/${item.id}`, { exerciseId: alt.id }),
                `${item.exercise.name} swapped for ${alt.name}`,
              );
              if (ok) setDialog(null);
              return ok;
            }}
          />
        )}
      </Dialog>
    </>
  );
}
