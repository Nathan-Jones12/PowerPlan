import { describe, expect, it } from 'vitest';
import {
  filterForUser,
  rankAlternatives,
  type ExerciseFacts,
  type UserContext,
} from '../src/rules/library.js';

const BODYWEIGHT = 1;
const DUMBBELLS = 2;
const BARBELL = 5;

let nextId = 100;
const ex = (over: Partial<ExerciseFacts> = {}): ExerciseFacts => ({
  id: nextId++,
  category: 'strength',
  movementPattern: 'squat',
  primaryMuscle: 'quadriceps',
  secondaryMuscles: [],
  difficulty: 1,
  equipmentIds: [BODYWEIGHT],
  contraindications: [],
  tagStatus: 'draft',
  ...over,
});

const user = (over: Partial<UserContext> = {}): UserContext => ({
  equipmentIds: new Set([BODYWEIGHT, DUMBBELLS]),
  bodyweightId: BODYWEIGHT,
  limitations: new Set(),
  experience: 'intermediate',
  ...over,
});

describe('filterForUser', () => {
  it('keeps exercises whose equipment the user has; bodyweight always counts', () => {
    const u = user({ equipmentIds: new Set([DUMBBELLS]) });
    expect(filterForUser(ex({ equipmentIds: [BODYWEIGHT] }), u).visible).toBe(true);
    expect(filterForUser(ex({ equipmentIds: [DUMBBELLS] }), u).visible).toBe(true);
    expect(filterForUser(ex({ equipmentIds: [] }), u).visible).toBe(true);
  });

  it('hides an exercise when any required equipment is missing', () => {
    const r = filterForUser(ex({ equipmentIds: [DUMBBELLS, BARBELL] }), user());
    expect(r).toMatchObject({ visible: false, reason: 'equipment' });
  });

  it('hides `avoid` for the user’s limitations, keeps `caution` with its warning', () => {
    const knee = user({ limitations: new Set(['knee']) });
    const avoid = ex({ contraindications: [{ limitation: 'knee', level: 'avoid', note: 'x' }] });
    const caution = ex({
      contraindications: [{ limitation: 'knee', level: 'caution', note: 'Go shallow.' }],
    });
    expect(filterForUser(avoid, knee)).toMatchObject({ visible: false, reason: 'avoid' });
    expect(filterForUser(caution, knee)).toEqual({
      visible: true,
      warnings: [{ limitation: 'knee', level: 'caution', note: 'Go shallow.' }],
    });
  });

  it('ignores tags for limitations the user does not have', () => {
    const r = filterForUser(
      ex({ contraindications: [{ limitation: 'wrist', level: 'avoid', note: 'x' }] }),
      user({ limitations: new Set(['knee']) }),
    );
    expect(r).toEqual({ visible: true, warnings: [] });
  });

  it('hides difficulty 3 for beginners unless "show all" is on', () => {
    const hard = ex({ difficulty: 3 });
    expect(filterForUser(hard, user({ experience: 'beginner' }))).toMatchObject({
      visible: false,
      reason: 'difficulty',
    });
    expect(filterForUser(hard, user({ experience: 'beginner', showAll: true })).visible).toBe(true);
    expect(filterForUser(hard, user({ experience: 'advanced' })).visible).toBe(true);
    expect(filterForUser(ex({ difficulty: 2 }), user({ experience: 'beginner' })).visible).toBe(
      true,
    );
  });

  it('hides unchecked exercises from users with limitations unless they ask for them', () => {
    const unchecked = ex({ tagStatus: null });
    expect(filterForUser(unchecked, user()).visible).toBe(true);
    const knee = user({ limitations: new Set(['knee']) });
    expect(filterForUser(unchecked, knee)).toMatchObject({ visible: false, reason: 'unchecked' });
    expect(filterForUser(unchecked, { ...knee, includeUnchecked: true }).visible).toBe(true);
  });

  it('lists `avoid` warnings before `caution` ones', () => {
    const r = filterForUser(
      ex({
        contraindications: [
          { limitation: 'knee', level: 'caution', note: 'c' },
          { limitation: 'wrist', level: 'avoid', note: 'a' },
        ],
      }),
      user({ limitations: new Set(['knee', 'wrist']) }),
    );
    expect(r.warnings.map((w) => w.level)).toEqual(['avoid', 'caution']);
  });
});

describe('rankAlternatives', () => {
  const source = ex({
    movementPattern: 'squat',
    primaryMuscle: 'quadriceps',
    secondaryMuscles: ['glutes', 'hamstrings'],
    difficulty: 2,
  });

  it('scores each rule from the spec', () => {
    // same pattern +3, same primary +2, two shared secondaries +2, easier +1 = 8
    const twin = ex({ secondaryMuscles: ['glutes', 'hamstrings'], difficulty: 1 });
    // hand-tagged +3, tagged for the user's knee +2, harder so no +1, different everything = 5
    const tagged = ex({
      movementPattern: 'hinge',
      primaryMuscle: 'glutes',
      difficulty: 3,
      category: 'strength',
    });
    // same primary +2, harder → 2
    const samePrimary = ex({ movementPattern: 'lunge', difficulty: 3 });

    const result = rankAlternatives(
      source,
      [twin, tagged, samePrimary],
      user({ limitations: new Set(['knee']) }),
      { tagged: [{ alternativeId: tagged.id, reason: 'joint_friendly', limitation: 'knee' }] },
    );
    expect(result.map((r) => [r.id, r.score])).toEqual([
      [twin.id, 8],
      [tagged.id, 5],
      [samePrimary.id, 2],
    ]);
    expect(result[1].tags).toEqual([{ reason: 'joint_friendly', limitation: 'knee' }]);
  });

  it('gives the +2 limitation bonus only for a limitation in focus', () => {
    const tagged = ex({ movementPattern: 'hinge', primaryMuscle: 'glutes', difficulty: 3 });
    const tags = [
      { alternativeId: tagged.id, reason: 'joint_friendly' as const, limitation: 'knee' },
    ];
    const noKnee = rankAlternatives(source, [tagged], user(), { tagged: tags });
    expect(noKnee[0].score).toBe(3);
    const painFlag = rankAlternatives(source, [tagged], user(), {
      tagged: tags,
      soreArea: 'knee',
    });
    expect(painFlag[0].score).toBe(5);
  });

  it('in the "this hurt" flow, ranks a caution for the sore area below a swap tagged for it', () => {
    const kneeCaution = [{ limitation: 'knee', level: 'caution' as const, note: 'Deep bend.' }];
    // same pattern +3, same primary +2, glutes + hamstrings +2, easier +1 = 8
    const squat = ex({
      secondaryMuscles: ['glutes', 'hamstrings'],
      contraindications: kneeCaution,
    });
    // tagged +3, for the knee +2, easier +1 = 6
    const bridge = ex({ movementPattern: 'hinge', primaryMuscle: 'glutes' });
    const tagged = [
      { alternativeId: bridge.id, reason: 'joint_friendly' as const, limitation: 'knee' },
    ];

    const browsing = rankAlternatives(source, [squat, bridge], user(), { tagged });
    expect(browsing.map((r) => [r.id, r.score])).toEqual([
      [squat.id, 8],
      [bridge.id, 4], // no knee in the profile, so no +2
    ]);

    const hurt = rankAlternatives(source, [squat, bridge], user(), { tagged, soreArea: 'knee' });
    expect(hurt.map((r) => [r.id, r.score])).toEqual([
      [bridge.id, 6],
      [squat.id, 8 - 5],
    ]);
  });

  it('applies the sore-area penalty only to cautions for that area', () => {
    const wristCaution = ex({
      contraindications: [{ limitation: 'wrist', level: 'caution', note: 'x' }],
    });
    const [r] = rankAlternatives(source, [wristCaution], user(), { tagged: [], soreArea: 'knee' });
    expect(r.score).toBe(3 + 2 + 1);
  });

  it('takes 2 off exercises already in the same day', () => {
    const a = ex({ difficulty: 1 });
    const [r] = rankAlternatives(source, [a], user(), { tagged: [], sameDay: new Set([a.id]) });
    expect(r.score).toBe(3 + 2 + 1 - 2);
  });

  it('only suggests candidates that pass the user’s filter', () => {
    const needsBarbell = ex({ equipmentIds: [BARBELL] });
    const avoidKnee = ex({
      contraindications: [{ limitation: 'knee', level: 'avoid', note: 'x' }],
    });
    const fine = ex();
    const result = rankAlternatives(
      source,
      [needsBarbell, avoidKnee, fine],
      user({ limitations: new Set(['knee']) }),
      {
        tagged: [
          { alternativeId: needsBarbell.id, reason: 'easier', limitation: null },
          { alternativeId: avoidKnee.id, reason: 'easier', limitation: null },
        ],
      },
    );
    expect(result.map((r) => r.id)).toEqual([fine.id]);
  });

  it('skips unrelated untagged exercises but keeps unrelated hand-tagged ones', () => {
    const unrelated = ex({ movementPattern: 'pull', primaryMuscle: 'lats' });
    const stretch = ex({ category: 'stretch' });
    const taggedUnrelated = ex({ movementPattern: 'pull', primaryMuscle: 'lats' });
    const result = rankAlternatives(source, [unrelated, stretch, taggedUnrelated], user(), {
      tagged: [{ alternativeId: taggedUnrelated.id, reason: 'no_equipment', limitation: null }],
    });
    expect(result.map((r) => r.id)).toEqual([taggedUnrelated.id]);
  });

  it('never suggests the exercise itself, and returns at most five', () => {
    const many = Array.from({ length: 8 }, () => ex());
    const result = rankAlternatives(source, [source, ...many], user(), { tagged: [] });
    expect(result).toHaveLength(5);
    expect(result.map((r) => r.id)).not.toContain(source.id);
  });

  it('with a reason, only returns swaps hand-tagged with that reason', () => {
    const easier = ex();
    const seated = ex();
    const plain = ex();
    const result = rankAlternatives(source, [easier, seated, plain], user(), {
      tagged: [
        { alternativeId: easier.id, reason: 'easier', limitation: null },
        { alternativeId: seated.id, reason: 'seated', limitation: 'seated' },
      ],
      reason: 'seated',
    });
    expect(result.map((r) => r.id)).toEqual([seated.id]);
  });

  it('breaks ties by more tags, then easier, then id', () => {
    const hard = ex({ difficulty: 2 });
    const easy = ex({ difficulty: 1, secondaryMuscles: [] });
    // hard: 3+2+1 = 6; easy: 3+2+1 = 6 → easy first
    const result = rankAlternatives(source, [hard, easy], user(), { tagged: [] });
    expect(result.map((r) => r.id)).toEqual([easy.id, hard.id]);
  });
});
