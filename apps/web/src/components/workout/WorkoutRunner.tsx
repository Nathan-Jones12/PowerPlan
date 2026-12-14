'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  api,
  ApiError,
  del,
  patch,
  post,
  type Alternative,
  type ExerciseCard,
  type ExerciseDetail,
  type PlanExercise,
  type SessionDetail,
  type SetLog,
  type Units,
} from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { frameAlt } from '@/lib/exercises';
import { prescriptionSummary, timeUnit } from '@/lib/plans';
import { formatDuration, fromKg, toKg } from '@/lib/units';
import { AppHeader } from '@/components/AppHeader';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FormError } from '@/components/ui/FormError';
import { Pills } from '@/components/ui/Choice';
import { WarningBadge } from '@/components/library/Badges';
import { PainFlow } from './PainFlow';
import { RestTimer } from './RestTimer';

const input =
  'h-12 w-full rounded-lg border border-line bg-background px-3 text-lg tabular-nums outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30';

/** Swaps made during this workout ("do this instead today"), kept if the page reloads. */
function useTodaySwaps(sessionId: string) {
  const key = `pp-swaps-${sessionId}`;
  const [swaps, setSwaps] = useState<Record<string, ExerciseCard>>({});
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(key);
      // Restoring saved state once on mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setSwaps(JSON.parse(saved));
    } catch {
      // storage unavailable: swaps last until reload
    }
  }, [key]);
  const add = (planExerciseId: string, ex: ExerciseCard) =>
    setSwaps((prev) => {
      const next = { ...prev, [planExerciseId]: ex };
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  return [swaps, add] as const;
}

function describeSet(s: SetLog, units: Units) {
  const parts: string[] = [];
  if (s.reps !== null) parts.push(`${s.reps} reps`);
  if (s.weightKg !== null && s.weightKg > 0) parts.push(`${fromKg(s.weightKg, units)} ${units}`);
  if (s.durationSeconds !== null) parts.push(formatDuration(s.durationSeconds));
  const main = parts.join(' × ');
  if (!s.painFlag) return main;
  return main ? `${main} · hurt` : 'Hurt';
}

export function WorkoutRunner() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const units: Units = (me.status === 'ready' && me.me.profile?.units) || 'kg';

  const [data, setData] = useState<SessionDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [details, setDetails] = useState<Record<number, ExerciseDetail>>({});
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);
  const [painOpen, setPainOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [busy, setBusy] = useState(false);
  // True only right after finishing here, so an old workout doesn't say "Workout saved".
  const [justSaved, setJustSaved] = useState(false);
  const [swaps, addSwap] = useTodaySwaps(id);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    api<SessionDetail>(`/api/sessions/${encodeURIComponent(id)}`)
      .then(setData)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) return;
        setLoadError(
          e instanceof ApiError && (e.status === 404 || e.status === 403)
            ? 'We could not find that workout.'
            : e instanceof ApiError
              ? e.message
              : 'Could not load this workout.',
        );
      });
  }, [id]);

  const items = data?.day?.exercises ?? [];
  const item: PlanExercise | undefined = items[index];
  const exercise = item ? (swaps[item.id] ?? item.exercise) : undefined;

  // Instructions and both demo frames come from the exercise detail.
  useEffect(() => {
    if (!exercise || details[exercise.id]) return;
    let cancelled = false;
    api<{ exercise: ExerciseDetail }>(`/api/exercises/${exercise.id}`)
      .then((r) => !cancelled && setDetails((d) => ({ ...d, [r.exercise.id]: r.exercise })))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [exercise, details]);

  const goTo = useCallback((i: number) => {
    setIndex(i);
    setRestEndsAt(null);
    // Move focus to the new exercise's name so keyboard and screen-reader users follow along.
    requestAnimationFrame(() => headingRef.current?.focus());
  }, []);

  if (loadError)
    return (
      <>
        <AppHeader />
        <main className="mx-auto w-full max-w-6xl px-4 sm:px-8 py-10">
          <p role="alert" className="text-danger">
            {loadError}
          </p>
          <Link
            href="/workout"
            className="mt-4 inline-block font-medium text-accent hover:underline"
          >
            ← Workout
          </Link>
        </main>
      </>
    );
  if (!data)
    return (
      <>
        <AppHeader />
        <p className="mx-auto w-full max-w-6xl px-4 sm:px-8 py-10 text-muted">Loading…</p>
      </>
    );

  const { session, sets } = data;
  if (session.endedAt)
    return (
      <Summary
        data={data}
        units={units}
        swapped={Object.values(swaps)}
        justSaved={justSaved}
      />
    );

  const done = exercise ? sets.filter((s) => s.exerciseId === exercise.id) : [];
  const nextSet = done.length + 1;
  const timed = item ? item.repsMin === null : false;
  const minutes = item ? timeUnit({ exercise: exercise ?? item.exercise }) === 'min' : false;
  const targetDone = item ? done.filter((s) => !s.painFlag).length >= item.sets : false;
  const detail = exercise ? details[exercise.id] : undefined;
  const lastSet = [...done].reverse().find((s) => !s.painFlag);

  async function logSet(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!exercise || !item) return;
    const form = new FormData(e.currentTarget);
    const num = (name: string) => {
      const v = String(form.get(name) ?? '').trim();
      return v === '' ? null : Number(v);
    };
    const weight = num('weight');
    const time = num('time');
    setBusy(true);
    setError(null);
    try {
      const res = await post<{ sets: SetLog[] }>(`/api/sessions/${session.id}/sets`, {
        exerciseId: exercise.id,
        setNumber: nextSet,
        reps: timed ? null : num('reps'),
        weightKg: timed || weight === null ? null : toKg(weight, units),
        durationSeconds: timed && time !== null ? Math.round(time * (minutes ? 60 : 1)) : null,
      });
      setData({ ...data!, sets: res.sets });
      if (item.restSeconds > 0) setRestEndsAt(Date.now() + item.restSeconds * 1000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not log that set.');
    } finally {
      setBusy(false);
    }
  }

  async function removeSet(setId: string) {
    try {
      const res = await del<{ sets: SetLog[] }>(`/api/sessions/${session.id}/sets/${setId}`);
      setData({ ...data!, sets: res.sets });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove that set.');
    }
  }

  async function reportPain() {
    if (!exercise) return false;
    try {
      const res = await post<{ sets: SetLog[] }>(`/api/sessions/${session.id}/sets`, {
        exerciseId: exercise.id,
        setNumber: nextSet,
        painFlag: true,
      });
      setData({ ...data!, sets: res.sets });
      setRestEndsAt(null);
      return true;
    } catch {
      return false;
    }
  }

  async function swap(alt: Alternative, inPlan: boolean) {
    if (!item) return false;
    if (inPlan) {
      try {
        await patch(`/api/plan-exercises/${item.id}`, { exerciseId: alt.id });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not change your plan.');
        setPainOpen(false);
        return false;
      }
    }
    addSwap(item.id, alt);
    setPainOpen(false);
    requestAnimationFrame(() => headingRef.current?.focus());
    return true;
  }

  if (finishing)
    return (
      <FinishForm
        data={data}
        onSaved={(d) => {
          setJustSaved(true);
          setData(d);
        }}
        onBack={() => setFinishing(false)}
      />
    );

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 sm:px-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {data.day ? `${data.day.planName} · ${data.day.name}` : 'Workout'}
            {items.length > 0 && ` · exercise ${index + 1} of ${items.length}`}
          </p>
          <Button variant="secondary" className="h-10" onClick={() => setFinishing(true)}>
            Finish workout
          </Button>
        </div>

        <FormError message={error} />

        {!item || !exercise ? (
          <p className="rounded-xl border border-line p-6 text-muted">
            This workout has no exercises. Press “Finish workout” when you are done.
          </p>
        ) : (
          <>
            <header className="flex flex-col gap-2">
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="text-3xl font-extrabold tracking-wide outline-none"
              >
                {exercise.name}
              </h1>
              <p className="text-muted">
                Target: {prescriptionSummary(item)}
                {swaps[item.id] && ` · swapped in for ${item.exercise.name} today`}
              </p>
              {exercise.warnings.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {exercise.warnings.map((w) => (
                    <WarningBadge key={w.limitation} warning={w} showNote />
                  ))}
                </div>
              )}
            </header>

            <div className="grid grid-cols-2 gap-3">
              {(detail?.imageUrls ?? (exercise.imageUrl ? [exercise.imageUrl] : [])).map(
                (src, i, all) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={src}
                    src={src}
                    alt={frameAlt(exercise.name, i, all.length)}
                    className="aspect-[4/3] w-full rounded-xl bg-foreground/5 object-cover"
                  />
                ),
              )}
            </div>

            {detail && detail.instructions.length > 0 && (
              <details className="rounded-xl border border-line p-4">
                <summary className="cursor-pointer font-medium">How to do it</summary>
                <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm">
                  {detail.instructions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </details>
            )}

            <section aria-labelledby="sets-heading" className="flex flex-col gap-3">
              <h2 id="sets-heading" className="text-lg font-semibold">
                Sets {Math.min(done.filter((s) => !s.painFlag).length, item.sets)} of {item.sets}
              </h2>
              {done.length > 0 && (
                <ol className="flex flex-col gap-2">
                  {done.map((s, i) => (
                    <li
                      key={s.id}
                      className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm ${s.painFlag ? 'border-danger bg-danger/5' : 'border-line'}`}
                    >
                      <span className="font-medium">Set {i + 1}</span>
                      <span className="flex-1">{describeSet(s, units)}</span>
                      <button
                        type="button"
                        onClick={() => removeSet(s.id)}
                        className="rounded px-2 py-1 text-muted transition hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"
                        aria-label={`Remove set ${i + 1}`}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ol>
              )}

              {restEndsAt !== null && (
                <RestTimer
                  endsAt={restEndsAt}
                  onAdd={(s) => setRestEndsAt((t) => (t ?? Date.now()) + s * 1000)}
                  onDone={() => setRestEndsAt(null)}
                />
              )}

              {/* Keyed on the exercise so the boxes refill for each one. */}
              <form
                key={exercise.id}
                onSubmit={logSet}
                className="flex flex-col gap-3 rounded-xl border border-line p-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  {timed ? (
                    <label className="col-span-2 flex flex-col gap-1 text-sm font-medium">
                      Time ({minutes ? 'minutes' : 'seconds'})
                      <input
                        name="time"
                        type="number"
                        inputMode="decimal"
                        min={minutes ? 0.5 : 1}
                        step={minutes ? 0.5 : 1}
                        required
                        defaultValue={
                          lastSet?.durationSeconds
                            ? lastSet.durationSeconds / (minutes ? 60 : 1)
                            : (item.durationSecondsMax ?? 0) / (minutes ? 60 : 1) || ''
                        }
                        className={input}
                      />
                    </label>
                  ) : (
                    <>
                      <label className="flex flex-col gap-1 text-sm font-medium">
                        Reps
                        <input
                          name="reps"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={1000}
                          required
                          defaultValue={lastSet?.reps ?? item.repsMax ?? ''}
                          className={input}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-sm font-medium">
                        Weight ({units}, optional)
                        <input
                          name="weight"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          defaultValue={lastSet?.weightKg ? fromKg(lastSet.weightKg, units) : ''}
                          placeholder={exercise.equipment.length ? '' : 'Bodyweight'}
                          className={input}
                        />
                      </label>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button type="submit" busy={busy} variant={targetDone ? 'secondary' : 'primary'}>
                    {targetDone ? `Log an extra set` : `Log set ${nextSet}`}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="border-danger text-danger"
                    onClick={() => setPainOpen(true)}
                  >
                    This hurt
                  </Button>
                </div>
              </form>
            </section>

            <nav
              aria-label="Exercises"
              className="flex flex-wrap justify-between gap-3 border-t border-line pt-4"
            >
              <Button variant="secondary" disabled={index === 0} onClick={() => goTo(index - 1)}>
                ← Previous
              </Button>
              {index < items.length - 1 ? (
                <Button
                  variant={targetDone ? 'primary' : 'secondary'}
                  onClick={() => goTo(index + 1)}
                >
                  Next: {swaps[items[index + 1].id]?.name ?? items[index + 1].exercise.name} →
                </Button>
              ) : (
                <Button
                  variant={targetDone ? 'primary' : 'secondary'}
                  onClick={() => setFinishing(true)}
                >
                  Finish workout
                </Button>
              )}
            </nav>
          </>
        )}
      </main>

      <Dialog open={painOpen} onClose={() => setPainOpen(false)} title="This hurt">
        {exercise && (
          <PainFlow
            exerciseName={exercise.name}
            exerciseId={exercise.id}
            dayId={data.day?.id ?? null}
            onReport={reportPain}
            onSwap={swap}
            onSkip={() => {
              setPainOpen(false);
              if (index < items.length - 1) goTo(index + 1);
              else setFinishing(true);
            }}
          />
        )}
      </Dialog>
    </>
  );
}

const EFFORT = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

function FinishForm({
  data,
  onSaved,
  onBack,
}: {
  data: SessionDetail;
  onSaved: (d: SessionDetail) => void;
  onBack: () => void;
}) {
  const [effort, setEffort] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(
        await patch<SessionDetail>(`/api/sessions/${data.session.id}`, {
          finish: true,
          effortRating: effort,
          notes: notes.trim() || null,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the workout.');
      setBusy(false);
    }
  }

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 sm:px-8 py-10">
        <h1 className="title-band text-3xl font-extrabold tracking-wide">Finish workout</h1>
        <p className="text-muted">{data.sets.filter((s) => !s.painFlag).length} sets logged.</p>
        <form onSubmit={save} className="flex flex-col gap-6">
          <FormError message={error} />
          <Pills
            legend="How hard was it? (1 = very easy, 10 = as hard as you could go)"
            name="effort"
            options={EFFORT}
            value={effort}
            onChange={setEffort}
          />
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Notes (optional)
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={1000}
              rows={4}
              className="rounded-lg border border-line bg-background p-3 text-base outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30"
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" busy={busy}>
              Save workout
            </Button>
            <Button type="button" variant="secondary" onClick={onBack}>
              Back to the workout
            </Button>
          </div>
        </form>
      </main>
    </>
  );
}

/** A finished workout: what was done, grouped by exercise. */
function Summary({
  data,
  units,
  swapped,
  justSaved,
}: {
  data: SessionDetail;
  units: Units;
  /** Exercises swapped in today (not in the plan day). */
  swapped: ExerciseCard[];
  /** The workout was finished on this screen just now (not opened from history). */
  justSaved: boolean;
}) {
  const names = new Map(
    [...(data.day?.exercises.map((e) => e.exercise) ?? []), ...swapped].map((e) => [e.id, e.name]),
  );
  const groups = new Map<number, SetLog[]>();
  for (const s of data.sets) groups.set(s.exerciseId, [...(groups.get(s.exerciseId) ?? []), s]);
  const pain = data.sets.filter((s) => s.painFlag).length;
  const started = new Date(data.session.startedAt);
  const minutes = Math.round(
    (new Date(data.session.endedAt!).getTime() - started.getTime()) / 60000,
  );

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 sm:px-8 py-10">
        <h1
          className="title-band text-3xl font-extrabold tracking-wide"
          role={justSaved ? 'status' : undefined}
        >
          {justSaved ? 'Workout saved' : 'Workout'}
        </h1>
        <p className="text-muted">
          {data.day ? `${data.day.name} · ` : ''}
          {started.toLocaleDateString()} · {minutes} min
          {data.session.effortRating ? ` · effort ${data.session.effortRating}/10` : ''}
        </p>
        {pain > 0 && (
          <p className="rounded-xl border border-danger bg-danger/5 p-4 text-sm">
            You reported pain {pain === 1 ? 'once' : `${pain} times`}. If it keeps happening, swap
            the exercise or check with a doctor. Your plan check will suggest a swap after two
            reports in two weeks.
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {[...groups].map(([exId, list]) => (
            <li key={exId} className="rounded-xl border border-line p-4">
              <p className="font-medium">{names.get(exId) ?? 'Exercise'}</p>
              <p className="text-sm text-muted">
                {list.map((s) => describeSet(s, units)).join(' · ')}
              </p>
            </li>
          ))}
        </ul>
        {data.session.notes && <p className="text-sm">Notes: {data.session.notes}</p>}
        <div className="flex flex-wrap gap-3">
          <Link
            href="/dashboard"
            className="inline-flex h-11 items-center rounded-lg bg-accent px-5 font-display text-lg font-bold uppercase tracking-wide text-on-accent transition hover:brightness-110 hover:shadow-md hover:shadow-accent/30"
          >
            Back to the dashboard
          </Link>
          <Link
            href="/workout"
            className="inline-flex h-11 items-center rounded-lg border border-line px-5 font-display text-lg font-bold uppercase tracking-wide transition hover:border-accent hover:bg-accent/10 hover:text-accent"
          >
            Workouts
          </Link>
        </div>
      </main>
    </>
  );
}
