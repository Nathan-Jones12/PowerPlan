import type { CheckFinding, CheckSeverity, PlanCheck } from '@/lib/api';
import { Button } from '@/components/ui/Button';

const STYLE: Record<CheckSeverity, { label: string; className: string }> = {
  doctor: { label: 'Check with a doctor', className: 'border-danger bg-danger/5' },
  warning: { label: 'Worth fixing', className: 'border-accent bg-accent/5' },
  info: { label: 'Suggestion', className: 'border-line' },
};

type Props = {
  check: PlanCheck | null;
  /** True while a newer check is on its way (after an edit). */
  stale: boolean;
  isActive: boolean;
  hasExercises: boolean;
  busy: boolean;
  onActivate: () => void;
  onDeactivate: () => void;
  /** For limitation findings: open the swap dialog for that exercise. */
  onSwap: (finding: CheckFinding) => void;
};

/** The plan checker's findings plus the activate button. Re-checked after every edit. */
export function CheckPanel({
  check,
  stale,
  isActive,
  hasExercises,
  busy,
  onActivate,
  onDeactivate,
  onSwap,
}: Props) {
  const findings = check?.findings ?? [];
  const seeDoctor = check?.needsRiskAcknowledgement ?? false;

  return (
    <section
      aria-labelledby="check-heading"
      aria-busy={stale || undefined}
      className="flex flex-col gap-4 rounded-2xl border border-line p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="check-heading" className="flex-1 text-xl font-semibold">
          Plan check
        </h2>
        {isActive ? (
          <Button variant="secondary" className="h-10" busy={busy} onClick={onDeactivate}>
            Stop using this plan
          </Button>
        ) : (
          <Button
            className="h-10"
            busy={busy}
            disabled={!check || !hasExercises}
            aria-describedby="activate-hint"
            onClick={onActivate}
          >
            Activate plan
          </Button>
        )}
      </div>

      <p id="activate-hint" className="text-sm text-muted">
        {isActive
          ? 'This is your active plan. Workouts follow it.'
          : !hasExercises
            ? 'Add some exercises, then activate the plan to start working out with it.'
            : seeDoctor
              ? 'Please talk to a doctor first. If you activate the plan now, we will show you a health notice to read and accept.'
              : 'Activating makes this the plan your workouts follow. Warnings don’t stop you, but have a look first.'}
      </p>

      {/* Announces the count after each re-check, not every message. */}
      <p aria-live="polite" className="text-sm font-medium">
        {check &&
          (findings.length === 0
            ? hasExercises
              ? 'No problems found.'
              : ''
            : `${findings.length} thing${findings.length === 1 ? '' : 's'} to look at`)}
      </p>

      {findings.length > 0 && (
        <ul className={`flex flex-col gap-2 transition-opacity ${stale ? 'opacity-60' : ''}`}>
          {findings.map((f, i) => (
            <li
              key={`${f.rule}-${f.planExerciseId ?? f.dayId ?? ''}-${i}`}
              className={`flex flex-wrap items-start gap-3 rounded-xl border p-3 text-sm ${STYLE[f.severity].className}`}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                  {STYLE[f.severity].label}
                </span>
                <span>{f.message}</span>
              </div>
              {f.rule === 'limitation' && f.planExerciseId && (
                <button
                  type="button"
                  onClick={() => onSwap(f)}
                  className="inline-flex h-9 items-center rounded-lg border border-line bg-background px-3 font-display text-base font-bold uppercase tracking-wide transition hover:border-accent hover:bg-accent/10 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  See swaps
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        General fitness guidance, not medical advice. Stop any exercise that causes pain.
      </p>
    </section>
  );
}
