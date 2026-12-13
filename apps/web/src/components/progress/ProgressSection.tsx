'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  api,
  ApiError,
  type ExerciseProgress,
  type ProgressSummary,
  type Units,
  type WeekVolume,
  type WeightEntry,
} from '@/lib/api';
import { BMI_NOTE, bmi, bmiCategory } from '@/lib/body';
import { capitalize } from '@/lib/exercises';
import { fromKg } from '@/lib/units';
import { WeightCard } from './WeightCard';

// Recessive axes and grid; one series colour from the theme (validated in both modes).
const AXIS = { stroke: 'var(--line)', tick: { fill: 'var(--muted)', fontSize: 12 } } as const;
const SERIES = 'var(--chart-1)';

const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const fmtDate = (iso: string) => shortDate.format(new Date(`${iso}T12:00:00Z`));

function timeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

/** One scoreboard number: small orange label, big condensed figure, optional unit and note. */
function Stat({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: string;
  unit?: string;
  hint?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line border-t-4 border-t-accent bg-surface p-5">
      <span className="font-display text-sm font-bold uppercase tracking-widest text-accent">
        {label}
      </span>
      <span className="font-display text-5xl font-extrabold leading-none tabular-nums sm:text-6xl">
        {value}
        {unit && <span className="ml-1.5 text-2xl font-bold text-muted">{unit}</span>}
      </span>
      {hint && <span className="text-sm text-muted">{hint}</span>}
    </div>
  );
}

/** What our tooltip contents read from Recharts' tooltip props. */
type TipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> };

function TooltipBox({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="rounded-lg border border-line bg-background px-3 py-2 text-sm shadow-md">
      <p className="font-medium">{title}</p>
      {lines.map((l) => (
        <p key={l} className="text-muted">
          {l}
        </p>
      ))}
    </div>
  );
}

/** Top muscles of a week, for the tooltip and the table. */
const topMuscles = (w: WeekVolume, n = 4) =>
  Object.entries(w.muscles)
    .slice(0, n)
    .map(([m, sets]) => `${capitalize(m)}: ${sets}`);

function VolumeChart({ weeks }: { weeks: WeekVolume[] }) {
  const data = weeks.map((w) => ({ ...w, label: fmtDate(w.weekStart) }));
  const Content = ({ active, payload }: TipProps) => {
    const w = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
    if (!w) return null;
    return (
      <TooltipBox
        title={`Week of ${w.label}: ${w.total} set${w.total === 1 ? '' : 's'}`}
        lines={topMuscles(w)}
      />
    );
  };
  return (
    <figure className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <figcaption>
        <h3 className="font-semibold">Working sets per week</h3>
        <p className="text-sm text-muted">Last 8 weeks. Hover a bar for the muscles trained.</p>
      </figcaption>
      <div className="h-56" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" {...AXIS} tickLine={false} />
            <YAxis allowDecimals={false} {...AXIS} tickLine={false} axisLine={false} />
            <Tooltip
              content={(p) => <Content active={p.active} payload={p.payload} />}
              cursor={{ fill: 'var(--line)', opacity: 0.5 }}
            />
            <Bar dataKey="total" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={32} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-accent">Show as a table</summary>
        <table className="mt-2 w-full text-left">
          <thead className="text-muted">
            <tr>
              <th className="py-1 font-medium">Week of</th>
              <th className="py-1 font-medium">Sets</th>
              <th className="py-1 font-medium">Muscles</th>
            </tr>
          </thead>
          <tbody>
            {[...data].reverse().map((w) => (
              <tr key={w.weekStart} className="border-t border-line">
                <td className="py-1">{w.label}</td>
                <td className="py-1 tabular-nums">{w.total}</td>
                <td className="py-1 text-muted">{topMuscles(w, 10).join(', ') || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function StrengthChart({
  exercises,
  units,
  tz,
}: {
  exercises: ProgressSummary['strengthExercises'];
  units: Units;
  tz: string;
}) {
  const [selected, setSelected] = useState(exercises[0]?.id ?? null);
  const [progress, setProgress] = useState<ExerciseProgress | null>(null);

  useEffect(() => {
    if (selected === null) return;
    let cancelled = false;
    api<ExerciseProgress>(`/api/progress/exercises/${selected}?tz=${encodeURIComponent(tz)}`)
      .then((p) => !cancelled && setProgress(p))
      .catch(() => !cancelled && setProgress(null));
    return () => {
      cancelled = true;
    };
  }, [selected, tz]);

  const data = (progress?.points ?? [])
    .filter((p) => p.bestE1rmKg !== null)
    .map((p) => ({
      label: fmtDate(p.date),
      e1rm: fromKg(p.bestE1rmKg!, units),
      top: p.topWeightKg === null ? null : fromKg(p.topWeightKg, units),
      reps: p.totalReps,
    }));

  const Content = ({ active, payload }: TipProps) => {
    const p = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
    if (!p) return null;
    return (
      <TooltipBox
        title={`${p.label}: ~${p.e1rm} ${units}`}
        lines={[`Heaviest set: ${p.top ?? '–'} ${units}`, `${p.reps} reps in total`]}
      />
    );
  };

  const latest = data.at(-1);
  const first = data[0];

  return (
    <figure className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <figcaption className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Estimated one-rep max</h3>
          <p className="text-sm text-muted">
            From your best set each workout (Epley formula, sets of 12 reps or fewer).
          </p>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span className="sr-only">Exercise</span>
          <select
            value={selected ?? ''}
            onChange={(e) => setSelected(Number(e.target.value))}
            className="h-10 rounded-lg border border-line bg-background px-3"
          >
            {exercises.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      </figcaption>
      {latest && (
        <p className="text-sm" aria-live="polite">
          <span className="text-2xl font-bold tabular-nums">
            {latest.e1rm} {units}
          </span>{' '}
          <span className="text-muted">
            latest
            {first &&
              data.length > 1 &&
              ` · ${latest.e1rm >= first.e1rm ? '+' : ''}${Math.round((latest.e1rm - first.e1rm) * 10) / 10} ${units} since ${first.label}`}
          </span>
        </p>
      )}
      {data.length === 0 ? (
        <p className="text-sm text-muted">
          {progress ? 'No weighted sets for this exercise yet.' : 'Loading…'}
        </p>
      ) : data.length === 1 ? (
        <p className="text-sm text-muted">Log this exercise in another workout to see a trend.</p>
      ) : (
        <div className="h-56" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" {...AXIS} tickLine={false} />
              <YAxis
                {...AXIS}
                tickLine={false}
                axisLine={false}
                domain={['auto', 'auto']}
                unit={` ${units}`}
                width={72}
              />
              <Tooltip
                content={Content}
                cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
              />
              <Line
                type="monotone"
                dataKey="e1rm"
                stroke={SERIES}
                strokeWidth={2}
                dot={{ r: 4, fill: SERIES, stroke: 'var(--background)', strokeWidth: 2 }}
                activeDot={{ r: 6, stroke: 'var(--background)', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {data.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-accent">Show as a table</summary>
          <table className="mt-2 w-full text-left">
            <thead className="text-muted">
              <tr>
                <th className="py-1 font-medium">Workout</th>
                <th className="py-1 font-medium">Est. 1RM</th>
                <th className="py-1 font-medium">Heaviest</th>
                <th className="py-1 font-medium">Reps</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((p, i) => (
                <tr key={`${p.label}-${i}`} className="border-t border-line tabular-nums">
                  <td className="py-1">{p.label}</td>
                  <td className="py-1">
                    {p.e1rm} {units}
                  </td>
                  <td className="py-1">{p.top ?? '–'}</td>
                  <td className="py-1">{p.reps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </figure>
  );
}

/** The dashboard's progress block: the scoreboard, body weight, weekly sets and strength trend. */
export function ProgressSection({
  units,
  daysPerWeek,
  heightCm,
}: {
  units: Units;
  daysPerWeek: number;
  heightCm: number | null;
}) {
  const tz = useMemo(() => timeZone(), []);
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [weights, setWeights] = useState<WeightEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<ProgressSummary>(`/api/progress/summary?tz=${encodeURIComponent(tz)}`),
      api<{ entries: WeightEntry[] }>('/api/metrics'),
    ])
      .then(([s, m]) => {
        setSummary(s);
        setWeights(m.entries);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load your progress.'));
  }, [tz]);

  if (error)
    return (
      <p role="alert" className="text-danger">
        {error}
      </p>
    );
  if (!summary || !weights) return <p className="text-muted">Loading your progress…</p>;

  const latest = weights.at(-1);
  const bodyMassIndex = bmi(latest?.weightKg, heightCm);
  const lifted = fromKg(summary.totalLiftedKg, units);

  return (
    <section aria-labelledby="progress-heading" className="flex flex-col gap-4">
      <h2 id="progress-heading" className="text-2xl">
        Your progress
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="This week"
          value={String(summary.workoutsThisWeek)}
          unit={`/ ${daysPerWeek}`}
          hint="Workouts, goal from your profile"
        />
        <Stat
          label="Streak"
          value={String(summary.streakWeeks)}
          unit={summary.streakWeeks === 1 ? 'week' : 'weeks'}
          hint="Weeks in a row with a workout"
        />
        <Stat
          label="Total lifted"
          value={compact.format(lifted)}
          unit={units}
          hint={`Across ${summary.totalWorkouts} workout${summary.totalWorkouts === 1 ? '' : 's'}`}
        />
        <Stat
          label="Body weight"
          value={latest ? String(fromKg(latest.weightKg, units)) : '–'}
          unit={latest ? units : undefined}
          hint={
            bodyMassIndex !== null ? (
              <span title={BMI_NOTE}>
                BMI <strong className="text-foreground">{bodyMassIndex}</strong> ·{' '}
                {bmiCategory(bodyMassIndex)}
              </span>
            ) : !latest ? (
              'Log a weigh-in below'
            ) : (
              <>
                <Link href="/onboarding" className="font-medium text-accent hover:underline">
                  Add your height
                </Link>{' '}
                to see your BMI
              </>
            )
          }
        />
      </div>
      {bodyMassIndex !== null && <p className="text-xs text-muted">{BMI_NOTE}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <WeightCard entries={weights} units={units} onChange={setWeights} />
        {summary.totalWorkouts === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-6 text-muted lg:col-span-2">
            Finish a workout and your training charts will appear here.{' '}
            <Link href="/workout" className="font-medium text-accent hover:underline">
              Start one
            </Link>
            .
          </p>
        ) : (
          <>
            <VolumeChart weeks={summary.weeklyVolume} />
            {summary.strengthExercises.length > 0 ? (
              <StrengthChart exercises={summary.strengthExercises} units={units} tz={tz} />
            ) : (
              <p className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
                Log a weighted set of 12 reps or fewer to see your estimated one-rep max.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
