import { Suspense } from 'react';
import { ExerciseView } from '@/components/library/ExerciseView';

/**
 * Exercise detail. The view reads the slug with useParams, which Cache Components requires to
 * sit inside <Suspense> so the rest of the page can be prerendered as a static shell.
 */
export default function ExercisePage() {
  return (
    <Suspense
      fallback={<p className="mx-auto w-full max-w-6xl px-4 sm:px-8 py-10 text-muted">Loading…</p>}
    >
      <ExerciseView />
    </Suspense>
  );
}
