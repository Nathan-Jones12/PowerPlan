import { describe, expect, it } from 'vitest';
import {
  checkClearance,
  checkConsecutiveDays,
  checkEmptyDays,
  checkLimitations,
  checkMusclesTrained,
  checkPainReports,
  checkPlan,
  checkRepRanges,
  checkSessionTime,
  dayMinutes,
  weekdays,
  type CheckDay,
  type CheckExercise,
  type CheckInput,
} from '../src/rules/checker.js';

let n = 0;
function ex(over: Partial<CheckExercise> = {}): CheckExercise {
  return {
    id: `e${++n}`,
    exerciseId: n,
    name: 'Squat',
    category: 'strength',
    primaryMuscle: 'quadriceps',
    secondaryMuscles: [],
    sets: 3,
    repsMin: 8,
    repsMax: 12,
    durationSecondsMax: null,
    restSeconds: 60,
    warnings: [],
    ...over,
  };
}
const day = (name: string, exercises: CheckExercise[]): CheckDay => ({
  id: name,
  name,
  exercises,
});
function input(days: CheckDay[], over: Partial<CheckInput> = {}): CheckInput {
  return {
    days,
    sessionMinutes: 45,
    goalReps: { min: 8, max: 12 },
    goalLabel: 'Build muscle',
    clearancePending: [],
    readinessFlagged: false,
    painReports: new Map(),
    ...over,
  };
}

/** One strength exercise per major group, so rule 3 is quiet. */
const balanced = () => [
  ex({ primaryMuscle: 'chest' }),
  ex({ primaryMuscle: 'lats' }),
  ex({ primaryMuscle: 'shoulders' }),
  ex({ primaryMuscle: 'quadriceps' }),
  ex({ primaryMuscle: 'abdominals' }),
];

describe('session time (rule 1)', () => {
  it('estimates sets × (40 s + rest)', () => {
    // 3 × (40 + 60) = 300 s each
    expect(dayMinutes(day('A', [ex(), ex()]))).toBe(10);
  });

  it('counts the time of timed sets instead of 40 s', () => {
    const bike = ex({
      category: 'cardio',
      sets: 1,
      repsMin: null,
      repsMax: null,
      durationSecondsMax: 1200,
      restSeconds: 0,
    });
    expect(dayMinutes(day('A', [bike]))).toBe(20);
  });

  it('warns about a day longer than the session length', () => {
    const long = day(
      'Legs',
      Array.from({ length: 10 }, () => ex()),
    ); // 50 min
    const findings = checkSessionTime(input([day('Short', [ex()]), long]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ dayId: 'Legs', severity: 'warning' });
    expect(findings[0].message).toContain('about 50 minutes');
    expect(findings[0].message).toContain('45-minute');
  });
});

describe('consecutive days (rule 2)', () => {
  it('spreads plan days across the week', () => {
    expect(weekdays(3)).toEqual([0, 2, 5]);
    expect(weekdays(5)).toEqual([0, 1, 3, 4, 6]);
    expect(weekdays(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('is quiet for 3 full-body days (never back to back)', () => {
    const days = [1, 2, 3].map((i) => day(`Full body ${i}`, [ex()]));
    expect(checkConsecutiveDays(input(days))).toEqual([]);
  });

  it('warns for 5 full-body days (Sunday, Monday, Tuesday in a row)', () => {
    const days = [1, 2, 3, 4, 5].map((i) => day(`Day ${i}`, [ex()]));
    const findings = checkConsecutiveDays(input(days));
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain('quadriceps hard 3 days in a row');
  });

  it('is quiet when a split rotates muscles', () => {
    const push = () => day('Push', [ex({ primaryMuscle: 'chest' })]);
    const pull = () => day('Pull', [ex({ primaryMuscle: 'lats' })]);
    const legs = () => day('Legs', [ex({ primaryMuscle: 'quadriceps' })]);
    expect(checkConsecutiveDays(input([push(), pull(), legs(), push(), pull(), legs()]))).toEqual(
      [],
    );
  });

  it('says "every day" for a muscle in all 7 days', () => {
    const days = Array.from({ length: 7 }, (_, i) =>
      day(`D${i}`, [ex({ primaryMuscle: 'abdominals' })]),
    );
    expect(checkConsecutiveDays(input(days))[0].message).toContain('every day');
  });

  it('ignores stretches and cardio', () => {
    const days = Array.from({ length: 7 }, (_, i) => day(`D${i}`, [ex({ category: 'stretch' })]));
    expect(checkConsecutiveDays(input(days))).toEqual([]);
  });
});

describe('muscles not trained (rule 3)', () => {
  it('lists the major groups nothing works', () => {
    const findings = checkMusclesTrained(
      input([day('A', [ex({ primaryMuscle: 'chest', secondaryMuscles: ['shoulders'] })])]),
      'build_muscle',
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain('back, legs and core');
    expect(findings[0].severity).toBe('info');
  });

  it('is quiet for a balanced plan, an empty plan and a mobility plan', () => {
    expect(checkMusclesTrained(input([day('A', balanced())]), 'general')).toEqual([]);
    expect(checkMusclesTrained(input([day('A', [])]), 'general')).toEqual([]);
    expect(checkMusclesTrained(input([day('A', [ex()])]), 'mobility')).toEqual([]);
  });
});

describe('limitations (rule 4)', () => {
  it("warns for each of the user's cautions with its note", () => {
    const squat = ex({
      warnings: [
        {
          limitation: 'knee',
          limitationName: 'Knee pain',
          level: 'caution',
          note: 'Keep the depth comfortable.',
        },
      ],
    });
    const findings = checkLimitations(input([day('Legs', [squat])]));
    expect(findings).toEqual([
      expect.objectContaining({ planExerciseId: squat.id, dayId: 'Legs', severity: 'warning' }),
    ]);
    expect(findings[0].message).toContain('knee pain: Keep the depth comfortable.');
  });

  it('suggests a swap for an exercise usually avoided', () => {
    const jump = ex({
      name: 'Box jump',
      warnings: [
        {
          limitation: 'knee',
          limitationName: 'Knee pain',
          level: 'avoid',
          note: 'Landing loads the knee.',
        },
      ],
    });
    expect(checkLimitations(input([day('Legs', [jump])]))[0].message).toContain('usually avoided');
  });
});

describe('clearance (rule 5)', () => {
  it('says to see a doctor while an OK is pending', () => {
    const findings = checkClearance(input([], { clearancePending: ['Pregnancy'] }));
    expect(findings).toEqual([expect.objectContaining({ rule: 'clearance', severity: 'doctor' })]);
    expect(findings[0].message).toContain('Pregnancy');
    expect(checkClearance(input([]))).toEqual([]);
  });

  it('says to see a doctor after a readiness "yes"', () => {
    expect(checkClearance(input([], { readinessFlagged: true }))).toEqual([
      expect.objectContaining({ rule: 'readiness', severity: 'doctor' }),
    ]);
  });
});

describe('rep ranges (rule 6)', () => {
  it('flags reps far from the goal, not ones nearby', () => {
    const heavy = ex({ repsMin: 2, repsMax: 3 }); // under half of 8
    const close = ex({ repsMin: 6, repsMax: 10 });
    const endless = ex({ repsMin: 20, repsMax: 25 }); // over 1.5 × 12
    const findings = checkRepRanges(input([day('A', [heavy, close, endless])]));
    expect(findings.map((f) => f.planExerciseId)).toEqual([heavy.id, endless.id]);
    expect(findings[0].message).toContain('8–12 usually used to build muscle');
  });

  it('skips goals without reps and timed exercises', () => {
    expect(
      checkRepRanges(input([day('A', [ex({ repsMin: 1, repsMax: 1 })])], { goalReps: null })),
    ).toEqual([]);
  });
});

describe('checkPlan', () => {
  it('sorts by severity, gives minutes per day and says when a risk notice is needed', () => {
    const squat = ex({
      warnings: [
        { limitation: 'knee', limitationName: 'Knee pain', level: 'caution', note: 'Careful.' },
      ],
    });
    const result = checkPlan(
      input([day('A', [squat])], { clearancePending: ['Pregnancy'] }),
      'build_muscle',
    );
    expect(result.findings.map((f) => f.severity)).toEqual(['doctor', 'warning', 'info']);
    expect(result.days).toEqual([{ dayId: 'A', minutes: 5 }]);
    expect(result.needsRiskAcknowledgement).toBe(true);
    expect(checkPlan(input([day('A', balanced())]), 'general')).toMatchObject({
      findings: [],
      needsRiskAcknowledgement: false,
    });
  });
});

describe('pain reports (rule 7)', () => {
  it('suggests a swap after 2 reports in the window, not 1', () => {
    const squat = ex({ name: 'Squat' });
    const row = ex({ name: 'Row' });
    const painReports = new Map([
      [squat.exerciseId, 2],
      [row.exerciseId, 1],
    ]);
    const findings = checkPainReports(input([day('A', [squat, row])], { painReports }));
    expect(findings).toEqual([
      expect.objectContaining({ rule: 'pain', planExerciseId: squat.id, severity: 'warning' }),
    ]);
    expect(findings[0].message).toContain('hurt 2 times in the last 14 days');
  });
});

describe('empty days (rule 8)', () => {
  it('warns about each day without exercises once the plan has some', () => {
    const findings = checkEmptyDays(input([day('A', [ex()]), day('B', []), day('C', [])]));
    expect(findings.map((f) => [f.rule, f.dayId, f.severity])).toEqual([
      ['empty_day', 'B', 'warning'],
      ['empty_day', 'C', 'warning'],
    ]);
    expect(findings[0].message).toContain('B has no exercises yet');
  });

  it('is quiet for a plan with nothing in it yet', () => {
    expect(checkEmptyDays(input([day('A', []), day('B', [])]))).toEqual([]);
  });
});
