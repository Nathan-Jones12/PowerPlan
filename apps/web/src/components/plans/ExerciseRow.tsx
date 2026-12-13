'use client';

import Link from 'next/link';
import type { PlanExercise, Prescription } from '@/lib/api';
import { capitalize, HIDDEN_REASON } from '@/lib/exercises';
import { timeUnit } from '@/lib/plans';
import { UncheckedBadge, WarningBadge } from '@/components/library/Badges';

const input =
  'h-10 w-full rounded-lg border border-line bg-background px-2 text-base tabular-nums outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30';
const iconButton =
  'inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-line px-2 font-display text-base font-bold uppercase tracking-wide transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40';
const iconButtonHover =
  'enabled:hover:border-accent enabled:hover:bg-accent/10 enabled:hover:text-accent';
const iconButtonDangerHover = 'enabled:hover:border-danger enabled:hover:bg-danger/10';

type Field = keyof Prescription;

/**
 * A number (or text) that saves when the user leaves the box or presses Enter. It is keyed on the
 * saved value, so it resets to whatever the server stored after every save, failed or not.
 */
function InlineInput(props: {
  id: string;
  label: string;
  value: string;
  type?: 'number' | 'text';
  min?: number;
  max?: number;
  maxLength?: number;
  className?: string;
  /** Resolves false if the save failed, which puts the saved value back. */
  onSave: (raw: string) => Promise<boolean>;
}) {
  return (
    <div className={`flex flex-col gap-1 ${props.className ?? ''}`}>
      <label htmlFor={props.id} className="text-xs font-medium text-muted">
        {props.label}
      </label>
      <input
        key={props.value}
        id={props.id}
        type={props.type ?? 'number'}
        inputMode={props.type === 'text' ? undefined : 'numeric'}
        defaultValue={props.value}
        min={props.min}
        max={props.max}
        maxLength={props.maxLength}
        className={input}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={async (e) => {
          const el = e.currentTarget;
          if (el.value.trim() === props.value) return;
          if (!(await props.onSave(el.value))) el.value = props.value;
        }}
      />
    </div>
  );
}

type Props = {
  item: PlanExercise;
  index: number;
  count: number;
  flagUnchecked: boolean;
  onSave: (changes: Partial<Prescription>, message: string) => Promise<boolean>;
  onMove: (to: number) => void;
  onSwap: () => void;
  onRemove: () => void;
};

export function ExerciseRow({
  item,
  index,
  count,
  flagUnchecked,
  onSave,
  onMove,
  onSwap,
  onRemove,
}: Props) {
  const ex = item.exercise;
  const minutes = timeUnit(item) === 'min';
  const timed = item.repsMin === null;
  const scale = minutes ? 60 : 1;
  const name = ex.name;

  // Empty or non-numbers go to the server as-is (NaN → null) so it explains what's wrong.
  const save = (field: Field, raw: string, label: string) => {
    let value: number | string | null;
    if (field === 'notes') value = raw.trim() || null;
    else {
      const n = Number(raw);
      value =
        raw.trim() === '' || !Number.isFinite(n)
          ? null
          : Math.round(n * (field.startsWith('duration') ? scale : 1));
    }
    return onSave({ [field]: value }, `${label} saved for ${name}`);
  };

  const id = (f: string) => `${item.id}-${f}`;
  const fmtTime = (s: number | null) => (s === null ? '' : String(s / scale));

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-start gap-3">
        <span
          aria-hidden
          className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground/5 text-sm font-semibold tabular-nums"
        >
          {index + 1}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Link
            href={`/library/${ex.slug}`}
            className="font-semibold hover:text-accent hover:underline"
          >
            {name}
          </Link>
          <span className="text-sm text-muted">{capitalize(ex.primaryMuscle)}</span>
          {(ex.warnings.length > 0 ||
            item.fit?.visible === false ||
            (flagUnchecked && !ex.checked)) && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {ex.warnings.map((w) => (
                <WarningBadge key={w.limitation} warning={w} />
              ))}
              {item.fit && !item.fit.visible && item.fit.reason !== 'avoid' && (
                <span className="inline-flex items-center rounded-full bg-danger/10 px-2.5 py-0.5 text-xs font-medium text-danger">
                  Not in your list: {HIDDEN_REASON[item.fit.reason]}
                </span>
              )}
              {flagUnchecked && !ex.checked && <UncheckedBadge />}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Actions for ${name}`}>
          <button
            type="button"
            id={id('up')}
            className={`${iconButton} ${iconButtonHover}`}
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
            aria-label={`Move ${name} up`}
          >
            ↑
          </button>
          <button
            type="button"
            id={id('down')}
            className={`${iconButton} ${iconButtonHover}`}
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
            aria-label={`Move ${name} down`}
          >
            ↓
          </button>
          <button
            type="button"
            className={`${iconButton} ${iconButtonHover}`}
            onClick={onSwap}
            aria-label={`Swap ${name}`}
          >
            Swap
          </button>
          <button
            type="button"
            className={`${iconButton} ${iconButtonDangerHover} text-danger`}
            onClick={onRemove}
            aria-label={`Remove ${name}`}
          >
            Remove
          </button>
        </div>
      </div>

      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <legend className="sr-only">
          Sets, {timed ? 'time' : 'reps'} and rest for {name}
        </legend>
        <InlineInput
          id={id('sets')}
          label="Sets"
          value={String(item.sets)}
          min={1}
          max={10}
          onSave={(v) => save('sets', v, 'Sets')}
        />
        {timed ? (
          <>
            <InlineInput
              id={id('dmin')}
              label={`Time from (${minutes ? 'min' : 's'})`}
              value={fmtTime(item.durationSecondsMin)}
              min={minutes ? 1 : 5}
              onSave={(v) => save('durationSecondsMin', v, 'Time')}
            />
            <InlineInput
              id={id('dmax')}
              label={`Time to (${minutes ? 'min' : 's'})`}
              value={fmtTime(item.durationSecondsMax)}
              min={minutes ? 1 : 5}
              onSave={(v) => save('durationSecondsMax', v, 'Time')}
            />
          </>
        ) : (
          <>
            <InlineInput
              id={id('rmin')}
              label="Reps from"
              value={String(item.repsMin)}
              min={1}
              max={100}
              onSave={(v) => save('repsMin', v, 'Reps')}
            />
            <InlineInput
              id={id('rmax')}
              label="Reps to"
              value={String(item.repsMax)}
              min={1}
              max={100}
              onSave={(v) => save('repsMax', v, 'Reps')}
            />
          </>
        )}
        <InlineInput
          id={id('rest')}
          label="Rest (s)"
          value={String(item.restSeconds)}
          min={0}
          max={600}
          onSave={(v) => save('restSeconds', v, 'Rest')}
        />
        <InlineInput
          id={id('notes')}
          label="Notes"
          type="text"
          maxLength={500}
          value={item.notes ?? ''}
          className="col-span-2 sm:col-span-1"
          onSave={(v) => save('notes', v, 'Notes')}
        />
      </fieldset>
    </li>
  );
}
