import type { Units } from './api';

const CM_PER_INCH = 2.54;

/** Body mass index: kg / m². Null without both height and weight. */
export function bmi(weightKg: number | null | undefined, heightCm: number | null | undefined) {
  if (!weightKg || !heightCm) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

/** WHO adult categories. Worded gently; the UI notes BMI ignores muscle. */
export function bmiCategory(value: number) {
  if (value < 18.5) return 'Below the healthy range';
  if (value < 25) return 'Healthy range';
  if (value < 30) return 'Above the healthy range';
  return 'Well above the healthy range';
}

export const BMI_NOTE =
  'BMI is a rough guide for adults. It does not tell muscle from fat, so it often reads high for people who lift.';

/** 178 cm → { feet: 5, inches: 10 } (inches rounded to the nearest half). */
export function cmToFeetInches(cm: number) {
  const total = Math.round((cm / CM_PER_INCH) * 2) / 2;
  let feet = Math.floor(total / 12);
  let inches = Math.round((total - feet * 12) * 2) / 2;
  if (inches >= 12) {
    feet += 1;
    inches -= 12;
  }
  return { feet, inches };
}

export const feetInchesToCm = (feet: number, inches: number) =>
  Math.round((feet * 12 + inches) * CM_PER_INCH * 10) / 10;

/** "5′ 10″" or "178 cm" */
export function formatHeight(cm: number, units: Units) {
  if (units === 'kg') return `${Math.round(cm)} cm`;
  const { feet, inches } = cmToFeetInches(cm);
  return `${feet}′ ${inches}″`;
}

/** Today's date in the browser's time zone, as YYYY-MM-DD. */
export function localToday() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
