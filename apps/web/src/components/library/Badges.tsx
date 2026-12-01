import type { Warning } from '@/lib/api';
import { capitalize, DIFFICULTY_LABEL } from '@/lib/exercises';

const base = 'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium';

export function DifficultyBadge({ level }: { level: 1 | 2 | 3 }) {
  return <span className={`${base} bg-foreground/5 text-muted`}>{DIFFICULTY_LABEL[level]}</span>;
}

/** Caution / avoid for one of the user's limitations. The note is in the title and for screen readers. */
export function WarningBadge({
  warning,
  showNote = false,
}: {
  warning: Warning;
  showNote?: boolean;
}) {
  const avoid = warning.level === 'avoid';
  return (
    <span className="inline-flex flex-col gap-1">
      <span
        title={warning.note}
        className={`${base} ${avoid ? 'bg-danger/10 text-danger' : 'bg-accent/10 text-accent'}`}
      >
        {avoid ? 'Usually avoided' : 'Caution'}: {warning.limitationName}
        {!showNote && <span className="sr-only">. {warning.note}</span>}
      </span>
      {showNote && <span className="text-sm">{warning.note}</span>}
    </span>
  );
}

export function UncheckedBadge() {
  return (
    <span
      className={`${base} border border-dashed border-line text-muted`}
      title="Nobody has checked this exercise against your limitations yet."
    >
      Not yet checked
    </span>
  );
}

export function MuscleList({ primary, secondary }: { primary: string; secondary: string[] }) {
  return (
    <span className="text-sm text-muted">
      {capitalize(primary)}
      {secondary.length > 0 && ` · also ${secondary.join(', ')}`}
    </span>
  );
}
