'use client';

import { useEffect, useState } from 'react';
import { api, ApiError, type Alternative } from '@/lib/api';
import { capitalize, swapLabels } from '@/lib/exercises';
import { Button } from '@/components/ui/Button';
import { DifficultyBadge, UncheckedBadge, WarningBadge } from '@/components/library/Badges';

type Props = {
  exerciseId: number;
  dayId: string;
  flagUnchecked: boolean;
  onPick: (alt: Alternative) => Promise<boolean>;
};

/** Ranked swaps for one plan exercise (exercises already in the day rank lower). */
export function SwapPicker({ exerciseId, dayId, flagUnchecked, onPick }: Props) {
  const [data, setData] = useState<{ alternatives: Alternative[]; notice: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ alternatives: Alternative[]; notice: string }>(
      `/api/exercises/${exerciseId}/alternatives?planDayId=${dayId}`,
    )
      .then((d) => !cancelled && setData(d))
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : 'Could not load swaps.');
      });
    return () => {
      cancelled = true;
    };
  }, [exerciseId, dayId]);

  if (error)
    return (
      <p role="alert" className="text-danger">
        {error}
      </p>
    );
  if (!data) return <p className="text-muted">Loading…</p>;
  if (data.alternatives.length === 0)
    return <p className="text-muted">No swaps that fit your equipment and limitations yet.</p>;

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-line">
        {data.alternatives.map((a) => {
          const labels = swapLabels(a.tags);
          return (
            <li key={a.id} className="flex items-center gap-3 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-medium leading-snug">{a.name}</span>
                <span className="text-sm text-muted">{capitalize(a.primaryMuscle)}</span>
                {labels.length > 0 && (
                  <span className="text-sm font-medium text-accent">{labels.join(' · ')}</span>
                )}
                <span className="flex flex-wrap gap-1.5">
                  <DifficultyBadge level={a.difficulty} />
                  {a.warnings.map((w) => (
                    <WarningBadge key={w.limitation} warning={w} />
                  ))}
                  {flagUnchecked && !a.checked && <UncheckedBadge />}
                </span>
              </div>
              <Button
                className="h-9 shrink-0 px-3"
                busy={picking === a.id}
                disabled={picking !== null}
                aria-label={`Use ${a.name} instead`}
                onClick={async () => {
                  setPicking(a.id);
                  if (!(await onPick(a))) setPicking(null);
                }}
              >
                Use this
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted">{data.notice}</p>
    </div>
  );
}
