import { Suspense } from 'react';
import { PlanEditor } from '@/components/plans/PlanEditor';

/** Plan builder. The editor reads the id with useParams, which must sit inside <Suspense>. */
export default function PlanPage() {
  return (
    <Suspense
      fallback={<p className="mx-auto w-full max-w-6xl px-4 sm:px-8 py-10 text-muted">Loading…</p>}
    >
      <PlanEditor />
    </Suspense>
  );
}
