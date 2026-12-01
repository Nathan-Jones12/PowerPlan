import { describe, expect, it } from 'vitest';
import {
  addWeeks,
  epley1RM,
  exerciseHistory,
  isValidTimeZone,
  localDate,
  weekStart,
  weekStreak,
  weeklyVolume,
  type LoggedSet,
} from '../src/rules/progress.js';

function set(over: Partial<LoggedSet> = {}): LoggedSet {
  return {
    sessionId: 's1',
    startedAt: new Date('2026-12-01T10:00:00Z'),
    exerciseId: 1,
    primaryMuscle: 'quadriceps',
    reps: 10,
    weightKg: 20,
    durationSeconds: null,
    painFlag: false,
    ...over,
  };
}

describe('epley1RM', () => {
  it('estimates weight × (1 + reps / 30)', () => {
    expect(epley1RM(100, 10)).toBe(133.3);
    expect(epley1RM(60, 5)).toBe(70);
  });

  it('is the weight itself for a single rep', () => {
    expect(epley1RM(100, 1)).toBe(100);
  });

  it('does not estimate above 12 reps, without weight or without reps', () => {
    expect(epley1RM(50, 13)).toBeNull();
    expect(epley1RM(null, 8)).toBeNull();
    expect(epley1RM(0, 8)).toBeNull();
    expect(epley1RM(50, 0)).toBeNull();
    expect(epley1RM(50, null)).toBeNull();
  });
});

describe('dates and weeks', () => {
  it('uses the user’s time zone for the calendar date', () => {
    const lateEvening = new Date('2026-12-01T03:30:00Z'); // still Nov 30 in New York
    expect(localDate(lateEvening, 'UTC')).toBe('2026-12-01');
    expect(localDate(lateEvening, 'America/New_York')).toBe('2026-11-30');
  });

  it('starts weeks on Monday', () => {
    expect(weekStart('2026-12-01')).toBe('2026-11-30'); // Tuesday → Monday
    expect(weekStart('2026-11-30')).toBe('2026-11-30'); // Monday
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // Sunday
    expect(addWeeks('2026-11-30', -1)).toBe('2026-11-23');
  });

  it('validates time zones', () => {
    expect(isValidTimeZone('Europe/London')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('weekStreak', () => {
  const today = '2026-12-02'; // Wednesday

  it('counts consecutive weeks with a workout, including this one', () => {
    expect(weekStreak(['2026-11-17', '2026-11-25', '2026-12-01'], today)).toBe(3);
  });

  it('keeps last week’s streak alive until this week is over', () => {
    expect(weekStreak(['2026-11-18', '2026-11-25'], today)).toBe(2);
  });

  it('breaks on a week with no workout', () => {
    expect(weekStreak(['2026-11-10', '2026-12-01'], today)).toBe(1);
    expect(weekStreak(['2026-11-10'], today)).toBe(0);
    expect(weekStreak([], today)).toBe(0);
  });
});

describe('weeklyVolume', () => {
  it('counts working sets per primary muscle per week, oldest week first', () => {
    const weeks = weeklyVolume(
      [
        set(),
        set(),
        set({ primaryMuscle: 'chest' }),
        set({ painFlag: true }), // a pain report is not work
        set({ reps: null, durationSeconds: null }),
        set({ startedAt: new Date('2026-11-24T10:00:00Z') }), // last week
        set({ startedAt: new Date('2026-09-01T10:00:00Z') }), // too old
      ],
      'UTC',
      '2026-12-02',
      3,
    );
    expect(weeks).toEqual([
      { weekStart: '2026-11-16', total: 0, muscles: {} },
      { weekStart: '2026-11-23', total: 1, muscles: { quadriceps: 1 } },
      { weekStart: '2026-11-30', total: 3, muscles: { quadriceps: 2, chest: 1 } },
    ]);
  });

  it('counts timed sets', () => {
    const [week] = weeklyVolume(
      [set({ reps: null, weightKg: null, durationSeconds: 30, primaryMuscle: 'abdominals' })],
      'UTC',
      '2026-12-02',
      1,
    );
    expect(week.muscles).toEqual({ abdominals: 1 });
  });
});

describe('exerciseHistory', () => {
  it('gives one point per workout with the best estimate, in date order', () => {
    const points = exerciseHistory(
      [
        set({ sessionId: 'b', startedAt: new Date('2026-11-28T10:00:00Z'), weightKg: 30, reps: 5 }),
        set({
          sessionId: 'a',
          startedAt: new Date('2026-11-21T10:00:00Z'),
          weightKg: 20,
          reps: 10,
        }),
        set({ sessionId: 'a', startedAt: new Date('2026-11-21T10:00:00Z'), weightKg: 25, reps: 8 }),
        set({ sessionId: 'a', startedAt: new Date('2026-11-21T10:00:00Z'), painFlag: true }),
      ],
      'UTC',
    );
    expect(points).toEqual([
      expect.objectContaining({
        sessionId: 'a',
        date: '2026-11-21',
        bestE1rmKg: 31.7, // 25 × (1 + 8/30)
        topWeightKg: 25,
        totalReps: 18,
        sets: 2,
      }),
      expect.objectContaining({ sessionId: 'b', bestE1rmKg: 35, topWeightKg: 30 }),
    ]);
  });

  it('has no estimate for bodyweight-only workouts', () => {
    const [point] = exerciseHistory([set({ weightKg: null })], 'UTC');
    expect(point).toMatchObject({ bestE1rmKg: null, topWeightKg: null, totalReps: 10 });
  });
});
