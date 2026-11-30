export const DISCLAIMER =
  'PowerPlan gives general fitness guidance, not medical advice. Check with a doctor before starting a new exercise program, especially if you are pregnant, have a heart condition or high blood pressure, or have had recent surgery.';

export function Disclaimer({ className = '' }: { className?: string }) {
  return <p className={`text-xs text-muted ${className}`}>{DISCLAIMER}</p>;
}
