import type { PlanExercise, PlanTemplate } from './api';

export const TEMPLATES: { key: PlanTemplate; label: string; hint: string }[] = [
  { key: 'full_body', label: 'Full body', hint: '3 days, every muscle each day' },
  { key: 'upper_lower', label: 'Upper / lower', hint: '4 days: upper body, lower body, repeat' },
  { key: 'ppl', label: 'Push / pull / legs', hint: '3 days split by movement' },
  { key: 'blank', label: 'Blank', hint: 'Start empty and add your own days' },
];

export const MAX_DAYS = 7;

/** Cardio is stored in seconds but reads better in minutes. */
export const timeUnit = (item: Pick<PlanExercise, 'exercise'>) =>
  item.exercise.category === 'cardio' ? 'min' : 's';

export function formatRange(min: number | null, max: number | null, unit = '') {
  if (min === null || max === null) return '';
  const u = unit ? ` ${unit}` : '';
  return min === max ? `${min}${u}` : `${min}–${max}${u}`;
}

/** "3 × 8–12 reps · rest 75 s" or "2 × 30–60 s hold" or "1 × 10–20 min". */
export function prescriptionSummary(item: PlanExercise) {
  const what =
    item.repsMin !== null
      ? `${formatRange(item.repsMin, item.repsMax)} reps`
      : timeUnit(item) === 'min'
        ? formatRange(item.durationSecondsMin! / 60, item.durationSecondsMax! / 60, 'min')
        : `${formatRange(item.durationSecondsMin, item.durationSecondsMax, 's')} hold`;
  const rest = item.restSeconds ? ` · rest ${item.restSeconds} s` : '';
  return `${item.sets} × ${what}${rest}`;
}
