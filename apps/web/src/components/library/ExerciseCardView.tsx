import Link from 'next/link';
import type { ExerciseCard } from '@/lib/api';
import { capitalize } from '@/lib/exercises';
import { equipmentLabel } from '@/lib/questionnaire';
import { DifficultyBadge, UncheckedBadge, WarningBadge } from './Badges';

type Props = {
  exercise: ExerciseCard;
  /** Show "Not yet checked" (only meaningful for users with limitations). */
  flagUnchecked: boolean;
  children?: React.ReactNode;
};

/** A library result. The whole card is one link; badges sit inside it. */
export function ExerciseCardView({ exercise: ex, flagUnchecked, children }: Props) {
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-line transition hover:border-accent hover:shadow-md has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-accent/40">
      <Link href={`/library/${ex.slug}`} className="flex flex-1 flex-col outline-none">
        <div className="aspect-[4/3] bg-foreground/5">
          {ex.imageUrl && (
            // External, pinned dataset images; next/image would need an image optimiser quota.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={ex.imageUrl}
              alt={`${ex.name}: start position`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          )}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h2 className="font-semibold leading-snug">{ex.name}</h2>
          <p className="text-sm text-muted">
            {capitalize(ex.primaryMuscle)} ·{' '}
            {ex.equipment.length ? ex.equipment.map(equipmentLabel).join(', ') : 'No equipment'}
          </p>
          <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
            <DifficultyBadge level={ex.difficulty} />
            {ex.warnings.map((w) => (
              <WarningBadge key={w.limitation} warning={w} />
            ))}
            {flagUnchecked && !ex.checked && <UncheckedBadge />}
          </div>
          {children}
        </div>
      </Link>
    </li>
  );
}
