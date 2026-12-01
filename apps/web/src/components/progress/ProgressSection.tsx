'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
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
} from '@/lib/api';
import { capitalize } from '@/lib/exercises';
import { fromKg } from '@/lib/units';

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

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line p-4">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-3xl font-bold tabular-nums">{value}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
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
    <figure className="flex flex-col gap-3 rounded-xl border border-line p-4">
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
    <figure className="flex flex-col gap-3 rounded-xl border border-line p-4">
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

/** The dashboard's progress block: stat tiles, weekly sets and the strength trend. */
export function ProgressSection({ units, daysPerWeek }: { units: Units; daysPerWeek: number }) {
  const tz = useMemo(() => timeZone(), []);
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ProgressSummary>(`/api/progress/summary?tz=${encodeURIComponent(tz)}`)
      .then(setSummary)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load your progress.'));
  }, [tz]);

  if (error)
    return (
      <p role="alert" className="text-danger">
        {error}
      </p>
    );
  if (!summary) return <p className="text-muted">Loading your progress…</p>;

  return (
    <section aria-labelledby="progress-heading" className="flex flex-col gap-4">
      <h2 id="progress-heading" className="text-xl font-semibold">
        Your progress
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Tile
          label="Workouts this week"
          value={`${summary.workoutsThisWeek} / ${daysPerWeek}`}
          hint="Goal from your profile"
        />
        <Tile
          label="Streak"
          value={`${summary.streakWeeks} week${summary.streakWeeks === 1 ? '' : 's'}`}
          hint="Weeks in a row with a workout"
        />
        <Tile
          label="Total workouts"
          value={String(summary.totalWorkouts)}
          hint={summary.lastWorkout ? `Last: ${fmtDate(summary.lastWorkout)}` : undefined}
        />
      </div>
      {summary.totalWorkouts === 0 ? (
        <p className="rounded-xl border border-line p-6 text-muted">
          Finish a workout and your charts will appear here.{' '}
          <Link href="/workout" className="font-medium text-accent hover:underline">
            Start one
          </Link>
          .
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <VolumeChart weeks={summary.weeklyVolume} />
          {summary.strengthExercises.length > 0 ? (
            <StrengthChart exercises={summary.strengthExercises} units={units} tz={tz} />
          ) : (
            <p className="rounded-xl border border-line p-6 text-sm text-muted">
              Log a weighted set of 12 reps or fewer to see your estimated one-rep max.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
