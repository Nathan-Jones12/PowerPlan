import type { Alternative, HiddenCounts } from './api';

export const DIFFICULTY_LABEL = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' } as const;

export const CATEGORY_LABEL: Record<string, string> = {
  strength: 'Strength',
  cardio: 'Cardio',
  mobility: 'Mobility',
  stretch: 'Stretch',
};

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "May be easier on your …" wording per limitation. Never "safe for" or "treats". */
const EASIER_ON: Record<string, string> = {
  knee: 'May be easier on your knees',
  lower_back: 'May be easier on your lower back',
  shoulder: 'May be easier on your shoulders',
  wrist: 'May be easier on your wrists',
  pregnancy: 'May be more comfortable during pregnancy',
  heart: 'May be gentler if you have a heart condition or high blood pressure',
  surgery: 'May be gentler while you recover from surgery',
  seated: 'Can be done seated',
};

/** One label per hand-tagged reason on a swap. */
export function swapLabels(tags: Alternative['tags']): string[] {
  const labels = tags.map((t) => {
    if (t.reason === 'joint_friendly')
      return (t.limitation && EASIER_ON[t.limitation]) || 'May be easier on your joints';
    if (t.reason === 'easier')
      return t.limitation && EASIER_ON[t.limitation] ? EASIER_ON[t.limitation] : 'Easier version';
    if (t.reason === 'no_equipment') return 'No equipment needed';
    return 'Can be done seated';
  });
  return [...new Set(labels)];
}

/** Why "For me" hid an exercise, in plain words. */
export const HIDDEN_REASON: Record<keyof HiddenCounts, string> = {
  equipment: 'needs equipment you don’t have',
  avoid: 'usually avoided with your limitations',
  difficulty: 'advanced (hidden for beginners)',
  unchecked: 'not yet checked for your limitations',
};

/** Alt text for a demo frame: the dataset has a start and an end position per exercise. */
export function frameAlt(name: string, index: number, count: number) {
  if (count === 2) return `${name}: ${index === 0 ? 'start' : 'end'} position`;
  return `${name}: demonstration ${index + 1} of ${count}`;
}
