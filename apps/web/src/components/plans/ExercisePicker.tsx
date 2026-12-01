'use client';

import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type ExerciseCard, type ExerciseList } from '@/lib/api';
import { capitalize } from '@/lib/exercises';
import { equipmentLabel } from '@/lib/questionnaire';
import { Button } from '@/components/ui/Button';
import { DifficultyBadge, UncheckedBadge, WarningBadge } from '@/components/library/Badges';

const PAGE_SIZE = 12;

type Props = {
  flagUnchecked: boolean;
  /** Exercise ids already in this day, marked so they aren't added twice by accident. */
  inDay: ReadonlySet<number>;
  onAdd: (ex: ExerciseCard) => Promise<boolean>;
};

/** "For me" library search inside the add-exercise dialog. */
export function ExercisePicker({ flagUnchecked, inDay, onAdd }: Props) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState('');
  const [muscles, setMuscles] = useState<string[]>([]);
  const [results, setResults] = useState<ExerciseCard[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<number | null>(null);
  // Announced inside the dialog: the page behind a modal is hidden from screen readers.
  const [added, setAdded] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    api<{ muscles: string[] }>('/api/exercises/filters')
      .then((f) => setMuscles(f.muscles))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  async function load(pageToLoad: number) {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      forMe: 'true',
      page: String(pageToLoad),
      limit: String(PAGE_SIZE),
    });
    if (q) params.set('q', q);
    if (muscle) params.set('muscle', muscle);
    try {
      const res = await api<ExerciseList>(`/api/exercises?${params}`);
      if (id !== requestId.current) return;
      setResults((prev) => (pageToLoad === 1 ? res.exercises : [...prev, ...res.exercises]));
      setTotal(res.total);
      setPage(pageToLoad);
    } catch (e) {
      if (id === requestId.current)
        setError(e instanceof ApiError ? e.message : 'Could not load exercises.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    // Re-run the search whenever it changes; state updates happen after the await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, muscle]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        Showing exercises that fit your equipment, level and limitations.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="picker-search" className="sr-only">
          Search exercises
        </label>
        <input
          id="picker-search"
          type="search"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search, e.g. squat or row"
          className="h-11 flex-1 rounded-lg border border-line bg-background px-3 text-base outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30"
        />
        <label htmlFor="picker-muscle" className="sr-only">
          Muscle
        </label>
        <select
          id="picker-muscle"
          value={muscle}
          onChange={(e) => setMuscle(e.target.value)}
          className="h-11 rounded-lg border border-line bg-background px-3 text-sm"
        >
          <option value="">All muscles</option>
          {muscles.map((m) => (
            <option key={m} value={m}>
              {capitalize(m)}
            </option>
          ))}
        </select>
      </div>

      <p aria-live="polite" className="text-sm font-medium">
        {!loading && !error && `${total} exercise${total === 1 ? '' : 's'}`}
      </p>
      <p
        role="status"
        className={
          added ? 'rounded-lg bg-accent/10 px-3 py-2 text-sm font-medium text-accent' : 'sr-only'
        }
      >
        {added ?? ''}
      </p>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      <ul className="flex flex-col divide-y divide-line">
        {results.map((ex) => (
          <li key={ex.id} className="flex items-center gap-3 py-3">
            <div className="h-14 w-16 shrink-0 overflow-hidden rounded-lg bg-foreground/5">
              {ex.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={ex.imageUrl}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-medium leading-snug">{ex.name}</span>
              <span className="text-sm text-muted">
                {capitalize(ex.primaryMuscle)} ·{' '}
                {ex.equipment.length ? ex.equipment.map(equipmentLabel).join(', ') : 'No equipment'}
              </span>
              <span className="flex flex-wrap gap-1.5">
                <DifficultyBadge level={ex.difficulty} />
                {ex.warnings.map((w) => (
                  <WarningBadge key={w.limitation} warning={w} />
                ))}
                {flagUnchecked && !ex.checked && <UncheckedBadge />}
              </span>
            </div>
            <Button
              variant={inDay.has(ex.id) ? 'secondary' : 'primary'}
              className="h-9 shrink-0 px-3"
              busy={adding === ex.id}
              disabled={adding !== null}
              aria-label={`Add ${ex.name}${inDay.has(ex.id) ? ' (already in this day)' : ''}`}
              onClick={async () => {
                setAdding(ex.id);
                setAdded(
                  (await onAdd(ex))
                    ? `Added ${ex.name}. Add more, or close this window.`
                    : `Could not add ${ex.name}. Close this window to see why.`,
                );
                setAdding(null);
              }}
            >
              {inDay.has(ex.id) ? 'Add again' : 'Add'}
            </Button>
          </li>
        ))}
      </ul>

      {!loading && !error && results.length === 0 && (
        <p className="text-muted">No exercises match. Try a different search or muscle.</p>
      )}
      {loading && <p className="text-muted">Loading…</p>}
      {!loading && results.length < total && (
        <Button variant="secondary" className="self-center" onClick={() => void load(page + 1)}>
          Show more ({total - results.length} left)
        </Button>
      )}
    </div>
  );
}
