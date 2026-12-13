'use client';

import { useState, type FormEvent } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError, del, post, type Units, type WeightEntry } from '@/lib/api';
import { localToday } from '@/lib/body';
import { fromKg, toKg } from '@/lib/units';
import { Button } from '@/components/ui/Button';
import { FormError } from '@/components/ui/FormError';

const AXIS = { stroke: 'var(--line)', tick: { fill: 'var(--muted)', fontSize: 12 } } as const;
const SERIES = 'var(--chart-1)';
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const fmtDate = (iso: string) => shortDate.format(new Date(`${iso}T12:00:00Z`));

const input =
  'h-11 rounded-lg border border-line bg-background px-3 text-base outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30';

type Props = {
  entries: WeightEntry[];
  units: Units;
  /** Called with the full, date-sorted list after a weigh-in is added, changed or removed. */
  onChange: (entries: WeightEntry[]) => void;
};

/** Log a weigh-in, see the trend, and remove mistakes. */
export function WeightCard({ entries, units, onChange }: Props) {
  const [date, setDate] = useState(localToday);
  const [weight, setWeight] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = Number(weight);
    const kg = toKg(value, units);
    if (!weight.trim() || !(kg >= 20 && kg <= 400)) {
      setError(
        units === 'kg'
          ? 'Enter a weight between 20 and 400 kg.'
          : 'Enter a weight between 45 and 880 lb.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { entry } = await post<{ entry: WeightEntry }>('/api/metrics', {
        date,
        weightKg: Math.round(kg * 100) / 100,
      });
      onChange(
        [...entries.filter((x) => x.date !== entry.date), entry].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      );
      setWeight('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await del(`/api/metrics/${id}`);
      onChange(entries.filter((x) => x.id !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove that weigh-in.');
    }
  }

  const data = entries.map((x) => ({ ...x, label: fmtDate(x.date), w: fromKg(x.weightKg, units) }));
  const latest = data.at(-1);
  const first = data[0];
  const change =
    latest && first && data.length > 1 ? Math.round((latest.w - first.w) * 10) / 10 : null;

  type TipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> };
  const Content = ({ active, payload }: TipProps) => {
    const p = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
    if (!p) return null;
    return (
      <div className="rounded-lg border border-line bg-background px-3 py-2 text-sm shadow-md">
        <p className="font-medium">
          {p.label}: {p.w} {units}
        </p>
      </div>
    );
  };

  return (
    <section
      aria-labelledby="weight-heading"
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 lg:col-span-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 id="weight-heading" className="text-xl">
            Body weight
          </h3>
          <p className="text-sm text-muted">
            {latest ? (
              <>
                Latest {latest.w} {units} on {latest.label}
                {change !== null &&
                  ` · ${change > 0 ? '+' : ''}${change} ${units} since ${first!.label}`}
              </>
            ) : (
              'Log your first weigh-in to start the chart.'
            )}
          </p>
        </div>
        <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Weight ({units})
            <input
              type="number"
              inputMode="decimal"
              step={0.1}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className={`${input} w-28`}
              aria-describedby={error ? 'weight-error' : undefined}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Date
            <input
              type="date"
              value={date}
              max={localToday()}
              onChange={(e) => setDate(e.target.value || localToday())}
              className={input}
            />
          </label>
          <Button type="submit" busy={busy}>
            {busy ? 'Saving…' : 'Log it'}
          </Button>
        </form>
      </div>

      <div id="weight-error">
        <FormError message={error} />
      </div>

      {data.length >= 2 && (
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
                content={(p) => <Content active={p.active} payload={p.payload} />}
                cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
              />
              <Line
                type="monotone"
                dataKey="w"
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
      {data.length === 1 && (
        <p className="text-sm text-muted">
          Log another weigh-in on a different day to see a trend.
        </p>
      )}

      {data.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-accent">
            Show all weigh-ins ({data.length})
          </summary>
          <table className="mt-2 w-full max-w-md text-left">
            <thead className="text-muted">
              <tr>
                <th className="py-1 font-medium">Date</th>
                <th className="py-1 font-medium">Weight</th>
                <th className="py-1">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((x) => (
                <tr key={x.id} className="border-t border-line tabular-nums">
                  <td className="py-1">{x.label}</td>
                  <td className="py-1">
                    {x.w} {units}
                  </td>
                  <td className="py-1 text-right">
                    <button
                      type="button"
                      onClick={() => remove(x.id)}
                      className="rounded px-2 py-1 text-muted transition hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"
                      aria-label={`Remove weigh-in on ${x.label}`}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
