'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useResetOnHide } from '@/lib/useResetOnHide';
import {
  ApiError,
  put,
  type Equipment,
  type Experience,
  type Goal,
  type GoalKey,
  type Limitation,
  type Location,
  type Profile,
  type Units,
} from '@/lib/api';
import {
  DAYS_PER_WEEK,
  EXPERIENCE,
  HAS_SEVERITY,
  LOCATION_EQUIPMENT,
  LOCATIONS,
  READINESS_QUESTIONS,
  SESSION_MINUTES,
  SEVERITY,
  equipmentLabel,
} from '@/lib/questionnaire';
import { Button } from '@/components/ui/Button';
import { Choice, Pills } from '@/components/ui/Choice';
import { FormError } from '@/components/ui/FormError';
import { DISCLAIMER } from '@/components/Disclaimer';

type Props = {
  goals: Goal[];
  equipment: Equipment[];
  limitations: Limitation[];
  /** The saved profile when editing; null for first-time setup. */
  initial: Profile | null;
};

type Picked = { severity: 1 | 2 | 3 | null; clearanceConfirmed: boolean };
type StepId =
  | 'goal'
  | 'experience'
  | 'where'
  | 'equipment'
  | 'schedule'
  | 'limitations'
  | 'clearance'
  | 'readiness';

const goalHint = (g: Goal) => {
  const reps = g.reps
    ? `${g.reps.min}–${g.reps.max} reps`
    : g.holdSeconds
      ? `${g.holdSeconds.min}–${g.holdSeconds.max} s holds`
      : '';
  const sets = g.sets ? `${g.sets.min}–${g.sets.max} sets` : '';
  return [sets, reps].filter(Boolean).join(' of ');
};

export function Questionnaire({ goals, equipment, limitations, initial }: Props) {
  const router = useRouter();
  const editing = initial !== null;
  const byName = useMemo(() => new Map(equipment.map((e) => [e.name, e.id])), [equipment]);
  const bodyweightId = byName.get('bodyweight');

  const [goal, setGoal] = useState<GoalKey | null>(initial?.goal ?? null);
  const [experience, setExperience] = useState<Experience | null>(initial?.experience ?? null);
  const [location, setLocation] = useState<Location | null>(initial?.location ?? null);
  const [equipmentIds, setEquipmentIds] = useState<Set<number>>(
    () => new Set(initial?.equipmentIds ?? []),
  );
  // Picking a place pre-ticks its usual equipment until the user changes the list.
  const [equipmentEdited, setEquipmentEdited] = useState(editing);
  const [daysPerWeek, setDaysPerWeek] = useState<number | null>(initial?.daysPerWeek ?? 3);
  const [sessionMinutes, setSessionMinutes] = useState<number | null>(
    initial?.sessionMinutes ?? 45,
  );
  const [units, setUnits] = useState<Units>(initial?.units ?? 'lb');
  const [picked, setPicked] = useState<Map<number, Picked>>(
    () =>
      new Map(
        (initial?.limitations ?? []).map((l) => [
          l.id,
          { severity: l.severity, clearanceConfirmed: Boolean(l.clearanceConfirmedAt) },
        ]),
      ),
  );
  // Editing keeps the earlier readiness result unless the user chooses to answer again.
  const [redoReadiness, setRedoReadiness] = useState(!editing);
  const [readiness, setReadiness] = useState<(boolean | null)[]>(() =>
    READINESS_QUESTIONS.map(() => null),
  );

  const needsClearance = limitations.filter((l) => l.requiresClearance && picked.has(l.id));
  const steps: StepId[] = [
    'goal',
    'experience',
    'where',
    'equipment',
    'schedule',
    'limitations',
    ...(needsClearance.length ? (['clearance'] as const) : []),
    'readiness',
  ];
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const isLast = stepIndex >= steps.length - 1;

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Reopening the questionnaire ("Edit profile") starts again at the first step.
  useResetOnHide(() => {
    setBusy(false);
    setError(null);
    setStepIndex(0);
  });

  // Move focus to the new step's heading so keyboard and screen-reader users know where they are.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  function chooseLocation(loc: Location) {
    setLocation(loc);
    if (!equipmentEdited) {
      setEquipmentIds(
        new Set(
          LOCATION_EQUIPMENT[loc].map((n) => byName.get(n)).filter((id): id is number => !!id),
        ),
      );
    }
  }

  function toggleEquipment(id: number, on: boolean) {
    setEquipmentEdited(true);
    setEquipmentIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function updateLimitation(id: number, change: Partial<Picked> | null) {
    setPicked((prev) => {
      const next = new Map(prev);
      if (change === null) next.delete(id);
      else next.set(id, { severity: null, clearanceConfirmed: false, ...prev.get(id), ...change });
      return next;
    });
  }

  const readinessYes = readiness.some((a) => a === true);

  function problem(): string | null {
    switch (step) {
      case 'goal':
        return goal ? null : 'Pick a goal to continue.';
      case 'experience':
        return experience ? null : 'Pick your experience level to continue.';
      case 'where':
        return location ? null : 'Pick where you will train to continue.';
      case 'schedule':
        return daysPerWeek && sessionMinutes ? null : 'Pick days per week and session length.';
      case 'readiness':
        return redoReadiness && readiness.some((a) => a === null)
          ? 'Answer every question (yes or no) to continue.'
          : null;
      default:
        return null;
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const issue = problem();
    if (issue) {
      setError(issue);
      return;
    }
    setError(null);
    if (!isLast) {
      setStepIndex((i) => i + 1);
      return;
    }
    setBusy(true);
    try {
      await put('/api/profile', {
        goal,
        experience,
        location,
        daysPerWeek,
        sessionMinutes,
        units,
        equipmentIds: [...equipmentIds],
        limitations: [...picked].map(([id, p]) => ({
          id,
          severity: p.severity,
          clearanceConfirmed: p.clearanceConfirmed,
        })),
        ...(redoReadiness ? { readinessAnswers: readiness } : {}),
      });
      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  function back() {
    setError(null);
    setStepIndex((i) => Math.max(0, i - 1));
  }

  const titles: Record<StepId, [string, ReactNode]> = {
    goal: ['What is your main goal?', 'This sets the suggested sets, reps and rest in your plan.'],
    experience: ['How experienced are you?', 'Beginners see simpler exercises first.'],
    where: ['Where will you train most?', 'We will pre-tick the usual equipment for that place.'],
    equipment: [
      'What equipment do you have?',
      'Bodyweight exercises are always included. Tick everything you can use.',
    ],
    schedule: ['How much time do you have?', 'The plan checker warns if a day runs too long.'],
    limitations: [
      'Anything we should plan around?',
      'Optional. PowerPlan will hide exercises that are commonly hard on these areas and suggest ones that may be easier on them.',
    ],
    clearance: [
      'Check with your doctor',
      'We strongly recommend a doctor’s OK before you start a plan with these conditions.',
    ],
    readiness: [
      'Before you start',
      'A few quick health questions, based on a standard pre-exercise checklist.',
    ],
  };
  const [title, subtitle] = titles[step];

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted">
          Step {stepIndex + 1} of {steps.length}
          {editing && ' · Editing your profile'}
        </p>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-line"
          role="progressbar"
          aria-label="Questionnaire progress"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={stepIndex + 1}
        >
          <div
            className="h-full rounded-full bg-accent transition-all"
            style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }}
          />
        </div>
      </div>

      <div>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-bold tracking-tight outline-none sm:text-3xl"
        >
          {title}
        </h1>
        <p className="mt-1 text-muted">{subtitle}</p>
      </div>

      <FormError message={error} />

      {step === 'goal' && (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Goal</legend>
          {goals.map((g) => (
            <Choice
              key={g.key}
              type="radio"
              name="goal"
              checked={goal === g.key}
              onChange={() => setGoal(g.key)}
              label={g.label}
              hint={goalHint(g)}
            />
          ))}
        </fieldset>
      )}

      {step === 'experience' && (
        <fieldset className="grid gap-3">
          <legend className="sr-only">Experience</legend>
          {EXPERIENCE.map((x) => (
            <Choice
              key={x.key}
              type="radio"
              name="experience"
              checked={experience === x.key}
              onChange={() => setExperience(x.key)}
              label={x.label}
              hint={x.hint}
            />
          ))}
        </fieldset>
      )}

      {step === 'where' && (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Where you train</legend>
          {LOCATIONS.map((l) => (
            <Choice
              key={l.key}
              type="radio"
              name="location"
              checked={location === l.key}
              onChange={() => chooseLocation(l.key)}
              label={l.label}
              hint={l.hint}
            />
          ))}
        </fieldset>
      )}

      {step === 'equipment' && (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Equipment</legend>
          {equipment.map((e) =>
            e.id === bodyweightId ? (
              <Choice
                key={e.id}
                type="checkbox"
                name="equipment"
                checked
                onChange={() => {}}
                label={equipmentLabel(e.name)}
                hint="Always included"
              />
            ) : (
              <Choice
                key={e.id}
                type="checkbox"
                name="equipment"
                checked={equipmentIds.has(e.id)}
                onChange={(on) => toggleEquipment(e.id, on)}
                label={equipmentLabel(e.name)}
              />
            ),
          )}
        </fieldset>
      )}

      {step === 'schedule' && (
        <div className="flex flex-col gap-6">
          <Pills
            legend="Days per week"
            name="daysPerWeek"
            options={DAYS_PER_WEEK.map((d) => ({ value: d, label: String(d) }))}
            value={daysPerWeek}
            onChange={setDaysPerWeek}
          />
          <Pills
            legend="Minutes per session"
            name="sessionMinutes"
            options={SESSION_MINUTES.map((m) => ({ value: m, label: `${m}` }))}
            value={sessionMinutes}
            onChange={setSessionMinutes}
          />
          <Pills
            legend="Show weights in"
            name="units"
            options={[
              { value: 'lb', label: 'Pounds (lb)' },
              { value: 'kg', label: 'Kilograms (kg)' },
            ]}
            value={units}
            onChange={setUnits}
          />
        </div>
      )}

      {step === 'limitations' && (
        <fieldset className="grid gap-3">
          <legend className="sr-only">Limitations</legend>
          {limitations.map((l) => {
            const p = picked.get(l.id);
            return (
              <Choice
                key={l.id}
                type="checkbox"
                name="limitations"
                checked={Boolean(p)}
                onChange={(on) => updateLimitation(l.id, on ? {} : null)}
                label={l.name.charAt(0).toUpperCase() + l.name.slice(1)}
                hint={
                  <>
                    {l.description}
                    {l.requiresClearance && (
                      <span className="mt-1 block font-medium text-foreground">
                        Needs a doctor’s OK before you start a plan.
                      </span>
                    )}
                  </>
                }
              >
                {p && HAS_SEVERITY.has(l.key) && (
                  <label className="ml-8 flex items-center gap-3 text-sm">
                    <span className="text-muted">How bad is it?</span>
                    <select
                      value={p.severity ?? ''}
                      onChange={(e) =>
                        updateLimitation(l.id, {
                          severity: e.target.value ? (Number(e.target.value) as 1 | 2 | 3) : null,
                        })
                      }
                      className="h-9 rounded-lg border border-line bg-background px-2"
                    >
                      <option value="">Not sure</option>
                      {SEVERITY.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </Choice>
            );
          })}
          <p className="text-sm text-muted">Nothing here? Leave everything unticked.</p>
        </fieldset>
      )}

      {step === 'clearance' && (
        <div className="flex flex-col gap-4">
          <p className="text-sm">
            You can finish setting up and build a plan now. Until you confirm your doctor’s OK, we
            will ask you to read a health notice before you start a plan.
          </p>
          <fieldset className="grid gap-3">
            <legend className="sr-only">Medical clearance</legend>
            {needsClearance.map((l) => (
              <Choice
                key={l.id}
                type="checkbox"
                name="clearance"
                checked={picked.get(l.id)?.clearanceConfirmed ?? false}
                onChange={(on) => updateLimitation(l.id, { clearanceConfirmed: on })}
                label={`My doctor has said it is OK for me to exercise (${l.name})`}
                hint="Tick this only after you have spoken to a doctor or midwife."
              />
            ))}
          </fieldset>
        </div>
      )}

      {step === 'readiness' && (
        <div className="flex flex-col gap-5">
          {!redoReadiness ? (
            <div className="rounded-xl border border-line p-4 text-sm">
              <p>
                You answered these questions
                {initial?.readinessAnsweredAt &&
                  ` on ${new Date(initial.readinessAnsweredAt).toLocaleDateString()}`}
                .{' '}
                {initial?.readinessFlagged
                  ? 'You answered yes to at least one, so please check with a doctor before you start.'
                  : 'You answered no to all of them.'}
              </p>
              <Button
                type="button"
                variant="secondary"
                className="mt-3"
                onClick={() => setRedoReadiness(true)}
              >
                Answer them again
              </Button>
            </div>
          ) : (
            <>
              {READINESS_QUESTIONS.map((q, i) => (
                <Pills
                  key={q}
                  legend={`${i + 1}. ${q}`}
                  name={`readiness-${i}`}
                  options={[
                    { value: 'yes', label: 'Yes' },
                    { value: 'no', label: 'No' },
                  ]}
                  value={readiness[i] === null ? null : readiness[i] ? 'yes' : 'no'}
                  onChange={(v) =>
                    setReadiness((prev) => prev.map((a, j) => (j === i ? v === 'yes' : a)))
                  }
                />
              ))}
              {readinessYes && (
                <div
                  role="status"
                  className="rounded-xl border border-accent bg-accent/5 p-4 text-sm"
                >
                  <p className="font-semibold">Please check with a doctor before you start.</p>
                  <p className="mt-1">
                    You answered yes to at least one question. That does not mean you cannot
                    exercise, but a doctor can tell you what is right for you. You can still set up
                    your profile and build a plan.
                  </p>
                </div>
              )}
            </>
          )}
          <p className="text-xs text-muted">{DISCLAIMER}</p>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-line pt-5">
        {stepIndex > 0 ? (
          <Button type="button" variant="secondary" onClick={back} disabled={busy}>
            Back
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" busy={busy}>
          {isLast ? (busy ? 'Saving…' : editing ? 'Save changes' : 'Finish setup') : 'Next'}
        </Button>
      </div>
    </form>
  );
}
