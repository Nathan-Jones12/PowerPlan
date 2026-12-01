'use client';

import { useEffect, useState } from 'react';
import { api, ApiError, type Alternative } from '@/lib/api';
import { capitalize, swapLabels } from '@/lib/exercises';
import { Button } from '@/components/ui/Button';
import { DifficultyBadge, WarningBadge } from '@/components/library/Badges';

/** Areas the "this hurt" flow asks about; keys match the API's limitation keys. */
const AREAS = [
  { key: 'knee', label: 'Knee' },
  { key: 'lower_back', label: 'Lower back' },
  { key: 'shoulder', label: 'Shoulder' },
  { key: 'wrist', label: 'Wrist' },
  { key: null, label: 'Somewhere else' },
] as const;

type Props = {
  exerciseName: string;
  exerciseId: number;
  dayId: string | null;
  /** Logs the pain report (a set with painFlag). Resolves false if it failed. */
  onReport: () => Promise<boolean>;
  /** Use the swap for the rest of today; `inPlan` also changes the plan. */
  onSwap: (alt: Alternative, inPlan: boolean) => Promise<boolean>;
  onSkip: () => void;
};

/**
 * "This hurt": stop first, then ask where, then offer swaps ranked for that area (the API's
 * "this hurt" ranking: swaps tagged as easier on it come first, ones with a caution for it last).
 */
export function PainFlow({ exerciseName, exerciseId, dayId, onReport, onSwap, onSkip }: Props) {
  const [area, setArea] = useState<string | null | undefined>(undefined);
  const [reported, setReported] = useState<'no' | 'busy' | 'yes' | 'failed'>('no');
  const [alts, setAlts] = useState<{ alternatives: Alternative[]; notice: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);

  async function choose(key: string | null) {
    setArea(key);
    setReported('busy');
    setReported((await onReport()) ? 'yes' : 'failed');
  }

  useEffect(() => {
    if (area === undefined) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (area) params.set('limitation', area);
    if (dayId) params.set('planDayId', dayId);
    api<{ alternatives: Alternative[]; notice: string }>(
      `/api/exercises/${exerciseId}/alternatives?${params}`,
    )
      .then((a) => !cancelled && setAlts(a))
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : 'Could not load swaps.');
      });
    return () => {
      cancelled = true;
    };
  }, [area, exerciseId, dayId]);

  return (
    <div className="flex flex-col gap-5 text-sm">
      <div className="rounded-xl border border-danger bg-danger/5 p-4">
        <p className="text-base font-semibold">Stop {exerciseName} now.</p>
        <p className="mt-1">
          Don’t push through pain. Rest for a moment. If the pain is sharp, doesn’t ease off, or
          comes with swelling, dizziness or chest pain, stop the workout and get medical advice.
        </p>
      </div>

      {area === undefined ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 font-medium">Where did it hurt?</legend>
          <div className="flex flex-wrap gap-2">
            {AREAS.map((a) => (
              <Button key={a.label} variant="secondary" onClick={() => choose(a.key)}>
                {a.label}
              </Button>
            ))}
          </div>
          <p className="text-muted">
            We note it so your plan check can suggest a swap if it keeps happening.
          </p>
        </fieldset>
      ) : (
        <>
          <p role="status" className="text-muted">
            {reported === 'busy' && 'Saving…'}
            {reported === 'yes' && 'Noted. Here are some swaps you could try instead.'}
            {reported === 'failed' &&
              'We could not save the report, but you can still pick a swap.'}
          </p>
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          {!alts && !error && <p className="text-muted">Loading swaps…</p>}
          {alts && alts.alternatives.length === 0 && (
            <p className="text-muted">No swaps that fit your equipment and limitations.</p>
          )}
          {alts && alts.alternatives.length > 0 && (
            <ul className="flex flex-col divide-y divide-line">
              {alts.alternatives.map((a) => {
                const labels = swapLabels(a.tags);
                return (
                  <li key={a.id} className="flex flex-col gap-2 py-3">
                    <div className="flex flex-col gap-1">
                      <span className="font-medium">{a.name}</span>
                      <span className="text-muted">{capitalize(a.primaryMuscle)}</span>
                      {labels.length > 0 && (
                        <span className="font-medium text-accent">{labels.join(' · ')}</span>
                      )}
                      <span className="flex flex-wrap gap-1.5">
                        <DifficultyBadge level={a.difficulty} />
                        {a.warnings.map((w) => (
                          <WarningBadge key={w.limitation} warning={w} />
                        ))}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(['today', 'plan'] as const).map((scope) => (
                        <Button
                          key={scope}
                          variant={scope === 'today' ? 'primary' : 'secondary'}
                          className="h-9 px-3"
                          busy={picking === `${a.id}-${scope}`}
                          disabled={picking !== null}
                          aria-label={`${scope === 'today' ? 'Do' : 'Swap in my plan:'} ${a.name}${scope === 'today' ? ' instead today' : ''}`}
                          onClick={async () => {
                            setPicking(`${a.id}-${scope}`);
                            if (!(await onSwap(a, scope === 'plan'))) setPicking(null);
                          }}
                        >
                          {scope === 'today' ? 'Do this instead today' : 'Also swap it in my plan'}
                        </Button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {alts && <p className="text-muted">{alts.notice}</p>}
          <Button variant="secondary" className="self-start" onClick={onSkip}>
            Skip this exercise
          </Button>
        </>
      )}
    </div>
  );
}
