import { Suspense } from 'react';
import { WorkoutRunner } from '@/components/workout/WorkoutRunner';

/** Workout mode. The runner reads the id with useParams, which must sit inside <Suspense>. */
export default function WorkoutSessionPage() {
  return (
    <Suspense fallback={<p className="mx-auto w-full max-w-3xl px-4 py-10 text-muted">Loading…</p>}>
      <WorkoutRunner />
    </Suspense>
  );
}
