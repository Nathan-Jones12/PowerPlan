import type { CheckFinding } from '@/lib/api';
import { Button } from '@/components/ui/Button';

type Props = {
  /** The checker's "check with a doctor" findings: why this notice is showing. */
  reasons: CheckFinding[];
  busy: boolean;
  onCancel: () => void;
  onAccept: () => void;
};

/**
 * Shown before activating a plan when the user still needs a doctor's OK or answered yes to a
 * readiness question. It doesn't stop them: it explains the risk and asks them to accept it.
 */
export function HealthNotice({ reasons, busy, onCancel, onAccept }: Props) {
  return (
    <div className="flex flex-col gap-4 text-sm leading-relaxed">
      <p className="text-base font-semibold">
        We strongly recommend you talk to a doctor before starting this plan.
      </p>
      {reasons.length > 0 && (
        <ul className="flex flex-col gap-2 rounded-xl border border-danger bg-danger/5 p-3">
          {reasons.map((r) => (
            <li key={r.rule}>{r.message}</li>
          ))}
        </ul>
      )}
      <p>
        Exercise puts extra strain on your heart, lungs, muscles and joints. With some health
        conditions, during pregnancy, or while recovering from surgery, the wrong kind or amount of
        exercise can cause injury or make a condition worse, and in rare cases it can be dangerous.
      </p>
      <p>
        PowerPlan gives general fitness guidance, not medical advice. It does not know your full
        medical history and cannot tell you whether exercise is right for you. A doctor can.
      </p>
      <p>
        If you continue, start gently and stop straight away if you feel chest pain, dizziness,
        unusual shortness of breath, or any pain that is sharp or getting worse, and get medical
        help if needed.
      </p>
      <p className="font-medium">
        By pressing OK you confirm you have read this and choose to start the plan at your own risk.
      </p>
      <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-4">
        <Button variant="secondary" onClick={onCancel} autoFocus>
          Not now
        </Button>
        <Button busy={busy} onClick={onAccept}>
          OK, start the plan
        </Button>
      </div>
    </div>
  );
}
