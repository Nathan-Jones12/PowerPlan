import { describe, expect, it } from 'vitest';
import { PLAN_TEMPLATES, moveItem, prescribe, type GoalTemplate } from '../src/rules/plans.js';

// Values from 002_reference_data.sql.
const muscle: GoalTemplate = {
  setsMin: 3,
  repsMin: 8,
  repsMax: 12,
  holdMin: null,
  holdMax: null,
  restSeconds: 75,
};
const general: GoalTemplate = {
  setsMin: 2,
  repsMin: 8,
  repsMax: 12,
  holdMin: null,
  holdMax: null,
  restSeconds: 60,
};
const mobility: GoalTemplate = {
  setsMin: 2,
  repsMin: null,
  repsMax: null,
  holdMin: 30,
  holdMax: 60,
  restSeconds: 15,
};

describe('prescribe', () => {
  it("uses the goal's sets, reps and rest for strength exercises", () => {
    expect(prescribe('strength', muscle, general)).toEqual({
      sets: 3,
      repsMin: 8,
      repsMax: 12,
      durationSecondsMin: null,
      durationSecondsMax: null,
      restSeconds: 75,
    });
  });

  it('gives stretches a hold time instead of reps', () => {
    const p = prescribe('stretch', muscle, general);
    expect(p).toMatchObject({ repsMin: null, durationSecondsMin: 30, durationSecondsMax: 60 });
    expect(p.restSeconds).toBe(15);
  });

  it("uses the mobility goal's hold times and rest", () => {
    expect(prescribe('mobility', mobility, general)).toMatchObject({
      sets: 2,
      durationSecondsMin: 30,
      durationSecondsMax: 60,
      restSeconds: 15,
    });
  });

  it('borrows reps and rest from "general" for a strength move in a mobility plan', () => {
    expect(prescribe('strength', mobility, general)).toMatchObject({
      sets: 2,
      repsMin: 8,
      repsMax: 12,
      durationSecondsMin: null,
      restSeconds: 60,
    });
  });

  it('gives cardio one block of minutes', () => {
    expect(prescribe('cardio', muscle, general)).toEqual({
      sets: 1,
      repsMin: null,
      repsMax: null,
      durationSecondsMin: 600,
      durationSecondsMax: 1200,
      restSeconds: 0,
    });
  });
});

describe('moveItem', () => {
  it('moves forwards and backwards', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('clamps a target past the end', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 99)).toEqual(['b', 'c', 'a']);
  });

  it('does not change the input', () => {
    const items = ['a', 'b'];
    moveItem(items, 0, 1);
    expect(items).toEqual(['a', 'b']);
  });
});

describe('templates', () => {
  it('name the days of each split', () => {
    expect(PLAN_TEMPLATES.blank).toEqual([]);
    expect(PLAN_TEMPLATES.full_body).toHaveLength(3);
    expect(PLAN_TEMPLATES.upper_lower).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B']);
    expect(PLAN_TEMPLATES.ppl).toEqual(['Push', 'Pull', 'Legs']);
  });
});
