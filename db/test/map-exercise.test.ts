import { describe, expect, it } from 'vitest';
import {
  mapEquipment,
  mapExercise,
  mapMovementPattern,
  shouldImport,
  slugify,
  type SourceExercise,
} from '../scripts/lib/map-exercise.ts';

const ex = (o: Partial<SourceExercise>): SourceExercise => ({
  id: 'X',
  name: 'X',
  force: 'push',
  level: 'beginner',
  mechanic: 'compound',
  equipment: 'body only',
  primaryMuscles: ['chest'],
  secondaryMuscles: [],
  instructions: ['Do it.'],
  category: 'strength',
  images: ['X/0.jpg', 'X/1.jpg'],
  ...o,
});

describe('equipment', () => {
  it.each([
    [{ name: 'Pushups' }, ['bodyweight']],
    [{ name: 'Pullups', force: 'pull' as const, primaryMuscles: ['lats'] }, ['pull-up bar']],
    [{ name: 'Dumbbell Bench Press', equipment: 'dumbbell' }, ['bench', 'dumbbells']],
    [{ name: 'Seated Dumbbell Press', equipment: 'dumbbell' }, ['bench', 'dumbbells']],
    [{ name: 'Seated Cable Rows', equipment: 'cable', force: 'pull' as const }, ['cable station']],
    [{ name: 'Incline Chest Press Machine', equipment: 'machine' }, ['machines']],
    [{ name: 'Decline Push-Up', equipment: null }, ['bodyweight']],
    [{ name: 'Dips - Triceps Version', primaryMuscles: ['triceps'] }, ['dip bars']],
    [{ name: 'Bench Dips', primaryMuscles: ['triceps'] }, ['bench']],
    [{ name: 'Running, Treadmill', equipment: 'machine', category: 'cardio' }, ['cardio machine']],
    [{ name: 'Curl', equipment: 'e-z curl bar' }, ['barbell']],
    [{ name: 'Sled Push', equipment: 'other' }, ['specialty']],
    [{ name: 'Front Plate Raise', equipment: 'other' }, ['barbell']],
    [{ name: 'Quad Stretch', equipment: 'other', category: 'stretching' }, ['bodyweight']],
    [{ name: 'Hamstring Stretch', equipment: null, category: 'stretching' }, ['bodyweight']],
    [{ name: 'Lateral Cone Hops', equipment: 'other', category: 'plyometrics' }, ['bodyweight']],
    [{ name: 'Front Box Jump', equipment: 'other', category: 'plyometrics' }, ['specialty']],
    [{ name: "Farmer's Walk", equipment: 'other', category: 'strongman' }, ['dumbbells']],
    [{ name: 'Band Assisted Pull-Up', equipment: 'other' }, ['pull-up bar', 'resistance bands']],
    [{ name: 'Dumbbell Flyes', equipment: 'dumbbell' }, ['bench', 'dumbbells']],
    [{ name: 'Barbell Hip Thrust', equipment: 'barbell' }, ['barbell', 'bench']],
    [{ name: 'Dumbbell Step Ups', equipment: 'dumbbell' }, ['bench', 'dumbbells']],
    [{ name: 'Step-up with Knee Raise', equipment: 'body only' }, ['bench']],
  ])('%o → %o', (o, expected) => {
    expect(mapEquipment(ex(o))).toEqual(expected);
  });
});

describe('movement pattern', () => {
  it.each([
    [{ name: 'Barbell Squat', primaryMuscles: ['quadriceps'] }, 'squat'],
    [
      { name: 'Romanian Deadlift', primaryMuscles: ['hamstrings'], force: 'pull' as const },
      'hinge',
    ],
    [{ name: 'Dumbbell Lunges', primaryMuscles: ['quadriceps'] }, 'lunge'],
    [{ name: 'Plank', primaryMuscles: ['abdominals'], force: 'static' as const }, 'core'],
    [{ name: 'Face Pull', primaryMuscles: ['shoulders'], force: 'pull' as const }, 'pull'],
    [{ name: 'Lateral Raise', primaryMuscles: ['shoulders'], force: 'push' as const }, 'push'],
    [{ name: 'Mountain Climbers', primaryMuscles: ['quadriceps'] }, 'core'],
    [{ name: 'Front Box Jump', primaryMuscles: ['hamstrings'], category: 'plyometrics' }, 'squat'],
    [{ name: "Farmer's Walk", primaryMuscles: ['forearms'] }, 'carry'],
    [{ name: 'Standing Calf Raises', primaryMuscles: ['calves'] }, null],
    [{ name: 'Quad Stretch', primaryMuscles: ['quadriceps'], category: 'stretching' }, null],
  ])('%o → %s', (o, expected) => {
    expect(mapMovementPattern(ex(o))).toBe(expected);
  });
});

describe('mapExercise', () => {
  it('maps fields, difficulty, images and source', () => {
    const row = mapExercise(
      ex({
        id: '3_4_Sit-Up',
        name: ' 3/4 Sit-Up ',
        level: 'expert',
        primaryMuscles: ['abdominals', 'hip flexors'],
        secondaryMuscles: ['abdominals', 'obliques'],
      }),
    );
    expect(row.slug).toBe('3-4-sit-up');
    expect(row.name).toBe('3/4 Sit-Up');
    expect(row.difficulty).toBe(3);
    expect(row.secondary_muscles).toEqual(['hip flexors', 'obliques']);
    expect(row.image_urls).toHaveLength(2);
    expect(row.media_url).toMatch(
      /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\/[0-9a-f]{40}\/exercises\/X\/0\.jpg$/,
    );
    expect(row.license).toBe('Unlicense');
  });

  it('treats olympic lifts as at least intermediate', () => {
    expect(mapExercise(ex({ category: 'olympic weightlifting' })).difficulty).toBe(2);
  });

  it('handles missing images', () => {
    const row = mapExercise(ex({ images: [] }));
    expect(row.media_url).toBeNull();
    expect(row.image_urls).toEqual([]);
  });
});

describe('import filter and slugs', () => {
  it("drops strongman except Farmer's Walk", () => {
    expect(shouldImport(ex({ category: 'strongman', name: 'Tire Flip' }))).toBe(false);
    expect(shouldImport(ex({ category: 'strongman', name: "Farmer's Walk" }))).toBe(true);
  });
  it('slugifies dataset ids', () => {
    expect(slugify('Barbell_Bench_Press_-_Medium_Grip')).toBe('barbell-bench-press-medium-grip');
  });
});
