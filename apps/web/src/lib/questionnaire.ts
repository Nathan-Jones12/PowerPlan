import type { Experience, GoalKey, Location } from './api';

/** Same labels as GET /api/goals; kept here so summaries don't need an extra request. */
export const GOAL_LABELS: Record<GoalKey, string> = {
  build_muscle: 'Build muscle',
  strength: 'Get stronger',
  lose_fat: 'Lose fat / get leaner',
  endurance: 'Improve endurance',
  general: 'General fitness',
  mobility: 'Mobility and flexibility',
};

export const EXPERIENCE: { key: Experience; label: string; hint: string }[] = [
  { key: 'beginner', label: 'Beginner', hint: 'New to training, or back after a long break' },
  { key: 'intermediate', label: 'Intermediate', hint: 'Training regularly for 6 months or more' },
  { key: 'advanced', label: 'Advanced', hint: 'Several years of consistent training' },
];

export const LOCATIONS: { key: Location; label: string; hint: string }[] = [
  { key: 'home', label: 'Home', hint: 'Living room, garage or spare room' },
  { key: 'gym', label: 'Gym', hint: 'Commercial, school or work gym' },
  { key: 'outdoors', label: 'Outdoors', hint: 'Park, track or playground' },
  { key: 'travel', label: 'Hotel / travel', hint: 'Hotel room or small hotel gym' },
];

/**
 * Equipment pre-ticked when a place is picked, until the user edits the list themselves.
 * Names match the API's equipment list; bodyweight is always included by the server.
 */
export const LOCATION_EQUIPMENT: Record<Location, string[]> = {
  home: [],
  gym: [
    'dumbbells',
    'kettlebell',
    'barbell',
    'bench',
    'pull-up bar',
    'machines',
    'cable station',
    'cardio machine',
    'dip bars',
    'medicine ball',
    'stability ball',
    'foam roller',
  ],
  outdoors: ['pull-up bar', 'dip bars'],
  travel: ['resistance bands'],
};

export const DAYS_PER_WEEK = [1, 2, 3, 4, 5, 6, 7];
export const SESSION_MINUTES = [15, 20, 30, 45, 60, 75, 90];

/** Limitations where "how bad is it" makes sense (pain), so the severity picker is shown. */
export const HAS_SEVERITY = new Set(['knee', 'lower_back', 'shoulder', 'wrist']);

export const SEVERITY = [
  { value: 1, label: 'Mild' },
  { value: 2, label: 'Moderate' },
  { value: 3, label: 'Severe' },
] as const;

/**
 * Readiness screen, modelled on the PAR-Q+ general health questions (reworded, not copied).
 * Any "yes" shows a "check with a doctor" message; only the yes/no outcome is stored.
 * The API expects exactly this many answers.
 */
export const READINESS_QUESTIONS = [
  'Has a doctor ever told you that you have a heart condition or high blood pressure?',
  'Do you get chest pain when resting, during everyday activities, or when you exercise?',
  'In the past 12 months, have you lost your balance because of dizziness, or passed out?',
  'Have you been diagnosed with any other long-term medical condition?',
  'Do you take prescribed medicine for a long-term medical condition?',
  'In the past 12 months, have you had a bone, joint or muscle problem that more activity could make worse?',
  'Has a doctor ever said you should only exercise under medical supervision?',
];

const EQUIPMENT_LABELS: Record<string, string> = {
  bodyweight: 'Bodyweight only',
  'pull-up bar': 'Pull-up bar',
  'cable station': 'Cable station',
  'cardio machine': 'Cardio machine (treadmill, bike, rower)',
};
/** "resistance bands" → "Resistance bands" */
export const equipmentLabel = (name: string) =>
  EQUIPMENT_LABELS[name] ?? name.charAt(0).toUpperCase() + name.slice(1);
