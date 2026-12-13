'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type ExerciseCard, type ExerciseList, type HiddenCounts } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { capitalize, CATEGORY_LABEL, DIFFICULTY_LABEL, HIDDEN_REASON } from '@/lib/exercises';
import { AppHeader } from '@/components/AppHeader';
import { Button } from '@/components/ui/Button';
import { ExerciseCardView } from '@/components/library/ExerciseCardView';

const PAGE_SIZE = 24;
type Filters = { muscles: string[]; categories: string[] };

const chip =
  'inline-flex h-9 cursor-pointer items-center rounded-full border border-line px-3.5 text-sm font-medium transition hover:border-accent hover:text-accent has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-on-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40';

function ChipGroup<T extends string | number>(props: {
  legend: string;
  name: string;
  value: T | null;
  options: { value: T | null; label: string }[];
  onChange: (v: T | null) => void;
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">{props.legend}</legend>
      <span aria-hidden className="mr-1 text-sm text-muted">
        {props.legend}
      </span>
      {props.options.map((o) => (
        <label key={String(o.value)} className={chip}>
          <input
            type="radio"
            name={props.name}
            className="sr-only"
            checked={props.value === o.value}
            onChange={() => props.onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

function Toggle(props: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span className="relative h-6 w-11 rounded-full bg-line transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-background after:shadow after:transition peer-checked:after:translate-x-5" />
      {props.label}
    </label>
  );
}

export default function LibraryPage() {
  const me = useMe();
  const profile = me.status === 'ready' ? me.me.profile : null;
  const hasLimitations = (profile?.limitations.length ?? 0) > 0;
  const isBeginner = profile?.experience === 'beginner';

  const [filters, setFilters] = useState<Filters | null>(null);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [forMe, setForMe] = useState(true);
  const [muscle, setMuscle] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [includeUnchecked, setIncludeUnchecked] = useState(false);

  const [results, setResults] = useState<ExerciseCard[]>([]);
  const [total, setTotal] = useState(0);
  const [hidden, setHidden] = useState<HiddenCounts | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  // "For me" needs a profile; fall back to the full library until the questionnaire is done.
  const forMeActive = forMe && profile !== null;

  useEffect(() => {
    api<Filters>('/api/exercises/filters')
      .then(setFilters)
      .catch(() => setFilters({ muscles: [], categories: [] }));
  }, []);

  // Search after the user pauses typing.
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(
    async (pageToLoad: number) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ page: String(pageToLoad), limit: String(PAGE_SIZE) });
      if (q) params.set('q', q);
      if (muscle) params.set('muscle', muscle);
      if (category) params.set('category', category);
      if (difficulty) params.set('difficulty', String(difficulty));
      if (forMeActive) {
        params.set('forMe', 'true');
        if (showAll) params.set('showAll', 'true');
        if (includeUnchecked) params.set('includeUnchecked', 'true');
      }
      try {
        const res = await api<ExerciseList>(`/api/exercises?${params}`);
        if (id !== requestId.current) return; // a newer search replaced this one
        setResults((prev) => (pageToLoad === 1 ? res.exercises : [...prev, ...res.exercises]));
        setTotal(res.total);
        setHidden(res.hidden);
        setPage(pageToLoad);
      } catch (e) {
        if (id === requestId.current)
          setError(e instanceof ApiError ? e.message : 'Could not load exercises.');
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [q, muscle, category, difficulty, forMeActive, showAll, includeUnchecked],
  );

  useEffect(() => {
    if (me.status !== 'ready') return;
    // Re-run the search whenever a filter changes; state updates happen after the await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(1);
  }, [load, me.status]);

  const hiddenEntries = hidden
    ? (Object.entries(hidden) as [keyof HiddenCounts, number][]).filter(([, n]) => n > 0)
    : [];

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 sm:px-8 py-10">
        <div>
          <h1 className="title-band text-3xl font-extrabold tracking-wide">Exercise library</h1>
          <p className="mt-1 text-muted">
            {forMeActive
              ? 'Showing exercises that fit your equipment, level and limitations.'
              : 'Showing every exercise.'}
          </p>
        </div>

        <section aria-label="Search and filters" className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label htmlFor="search" className="sr-only">
              Search exercises
            </label>
            <input
              id="search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search, e.g. squat or row"
              className="h-11 flex-1 rounded-lg border border-line bg-background px-3 text-base outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30"
            />
            <label htmlFor="muscle" className="sr-only">
              Muscle
            </label>
            <select
              id="muscle"
              value={muscle ?? ''}
              onChange={(e) => setMuscle(e.target.value || null)}
              className="h-11 rounded-lg border border-line bg-background px-3 text-sm"
            >
              <option value="">All muscles</option>
              {filters?.muscles.map((m) => (
                <option key={m} value={m}>
                  {capitalize(m)}
                </option>
              ))}
            </select>
          </div>

          <ChipGroup
            legend="Type"
            name="category"
            value={category}
            onChange={setCategory}
            options={[
              { value: null, label: 'All' },
              ...(filters?.categories ?? []).map((c) => ({
                value: c,
                label: CATEGORY_LABEL[c] ?? capitalize(c),
              })),
            ]}
          />
          <ChipGroup
            legend="Level"
            name="difficulty"
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: null, label: 'Any' },
              ...([1, 2, 3] as const).map((d) => ({ value: d, label: DIFFICULTY_LABEL[d] })),
            ]}
          />

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-4">
            <Toggle label="For me" checked={forMeActive} disabled={!profile} onChange={setForMe} />
            {forMeActive && hasLimitations && (
              <Toggle
                label="Include exercises not yet checked"
                checked={includeUnchecked}
                onChange={setIncludeUnchecked}
              />
            )}
            {forMeActive && isBeginner && (
              <Toggle label="Show advanced exercises" checked={showAll} onChange={setShowAll} />
            )}
            {me.status === 'ready' && !profile && (
              <p className="text-sm text-muted">
                <Link href="/onboarding" className="font-medium text-accent hover:underline">
                  Set up your profile
                </Link>{' '}
                to filter the library to your equipment and limitations.
              </p>
            )}
          </div>
        </section>

        <div aria-live="polite" className="flex flex-col gap-1 text-sm">
          {!loading && !error && (
            <p className="font-medium">
              {total} exercise{total === 1 ? '' : 's'}
            </p>
          )}
          {forMeActive && hiddenEntries.length > 0 && (
            <p className="text-muted">
              Hidden:{' '}
              {hiddenEntries.map(([reason, n]) => `${n} ${HIDDEN_REASON[reason]}`).join(' · ')}
            </p>
          )}
          {forMeActive && hasLimitations && !includeUnchecked && (hidden?.unchecked ?? 0) > 0 && (
            <p className="text-muted">
              We are still checking the library against limitations. Exercises we have not checked
              yet are hidden so you only see ones with warnings where they apply.
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}

        {results.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((ex) => (
              <ExerciseCardView key={ex.id} exercise={ex} flagUnchecked={hasLimitations} />
            ))}
          </ul>
        )}

        {!loading && !error && results.length === 0 && (
          <p className="rounded-xl border border-line p-6 text-muted">
            No exercises match. Try a different search
            {forMeActive ? ', clear a filter, or turn off “For me”.' : ' or clear a filter.'}
          </p>
        )}

        {loading && <p className="text-muted">Loading…</p>}

        {!loading && results.length < total && (
          <Button variant="secondary" className="self-center" onClick={() => void load(page + 1)}>
            Show more ({total - results.length} left)
          </Button>
        )}
      </main>
    </>
  );
}
