import type { Units } from './api';

const KG_PER_LB = 0.45359237;

/** The API stores kg; the user types and reads their own unit. */
export const toKg = (value: number, units: Units) => (units === 'lb' ? value * KG_PER_LB : value);

/** kg → the user's unit, rounded to what a scale or a dumbbell rack would show. */
export function fromKg(kg: number, units: Units) {
  const value = units === 'lb' ? kg / KG_PER_LB : kg;
  return Math.round(value * 10) / 10;
}

export function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (!m) return `${s} s`;
  return s ? `${m} min ${s} s` : `${m} min`;
}
