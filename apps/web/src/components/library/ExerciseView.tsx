'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError, type Alternative, type ExerciseDetail, type Fit } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { capitalize, CATEGORY_LABEL, frameAlt, HIDDEN_REASON, swapLabels } from '@/lib/exercises';
import { equipmentLabel } from '@/lib/questionnaire';
import { AppHeader } from '@/components/AppHeader';
import { DifficultyBadge, UncheckedBadge, WarningBadge } from '@/components/library/Badges';
import { ExerciseCardView } from '@/components/library/ExerciseCardView';

type Detail = { exercise: ExerciseDetail; fit: Fit | null };
type Alts = { alternatives: Alternative[]; notice: string };

export function ExerciseView() {
  const { slug } = useParams<{ slug: string }>();
  const me = useMe();
  const profile = me.status === 'ready' ? me.me.profile : null;
  const hasLimitations = (profile?.limitations.length ?? 0) > 0;

  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alts, setAlts] = useState<Alts | null>(null);
  const [altsError, setAltsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<Detail>(`/api/exercises/${encodeURIComponent(slug)}`)
      .then((d) => !cancelled && setDetail(d))
      .catch((e) => {
        if (cancelled || (e instanceof ApiError && e.status === 401)) return;
        setError(
          e instanceof ApiError && e.status === 404
            ? 'We could not find that exercise.'
            : e instanceof ApiError
              ? e.message
              : 'Could not load this exercise.',
        );
      });
    api<Alts>(`/api/exercises/${encodeURIComponent(slug)}/alternatives`)
      .then((a) => !cancelled && setAlts(a))
      .catch((e) => {
        if (cancelled || (e instanceof ApiError && e.status === 401)) return;
        setAltsError(
          e instanceof ApiError && e.status === 409 ? 'profile' : 'Could not load suggested swaps.',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const ex = detail?.exercise;

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 sm:px-8 py-10">
        <Link href="/library" className="text-sm font-medium text-accent hover:underline">
          ← Back to the library
        </Link>

        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        {!ex && !error && <p className="text-muted">Loading…</p>}

        {ex && (
          <>
            <header className="flex flex-col gap-3">
              <h1 className="title-band text-3xl font-extrabold tracking-wide">{ex.name}</h1>
              <div className="flex flex-wrap gap-1.5">
                <DifficultyBadge level={ex.difficulty} />
                <span className="inline-flex items-center rounded-full bg-foreground/5 px-2.5 py-0.5 text-xs font-medium text-muted">
                  {CATEGORY_LABEL[ex.category] ?? capitalize(ex.category)}
                </span>
                {hasLimitations && !ex.checked && <UncheckedBadge />}
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
                <dt className="text-muted">Main muscle</dt>
                <dd>{capitalize(ex.primaryMuscle)}</dd>
                {ex.secondaryMuscles.length > 0 && (
                  <>
                    <dt className="text-muted">Also works</dt>
                    <dd>{ex.secondaryMuscles.map(capitalize).join(', ')}</dd>
                  </>
                )}
                <dt className="text-muted">Equipment</dt>
                <dd>
                  {ex.equipment.length ? ex.equipment.map(equipmentLabel).join(', ') : 'None'}
                </dd>
              </dl>
            </header>

            {detail.fit && !detail.fit.visible && (
              <p className="rounded-xl border border-line bg-foreground/5 p-4 text-sm">
                Not in your “For me” list: {HIDDEN_REASON[detail.fit.reason]}.
              </p>
            )}

            {ex.warnings.length > 0 && (
              <section aria-labelledby="warnings-heading" className="flex flex-col gap-3">
                <h2 id="warnings-heading" className="text-lg font-semibold">
                  For your limitations
                </h2>
                <ul className="flex flex-col gap-3">
                  {ex.warnings.map((w) => (
                    <li key={w.limitation} className="rounded-xl border border-line p-4">
                      <WarningBadge warning={w} showNote />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {ex.imageUrls.length > 0 && (
              <section aria-label="Demonstration" className="grid gap-3 sm:grid-cols-2">
                {ex.imageUrls.map((url, i) => (
                  <figure key={url} className="overflow-hidden rounded-xl border border-line">
                    {/* eslint-disable-next-line @next/next/no-img-element -- pinned dataset images */}
                    <img
                      src={url}
                      alt={frameAlt(ex.name, i, ex.imageUrls.length)}
                      className="aspect-[4/3] w-full bg-foreground/5 object-cover"
                    />
                    {ex.imageUrls.length === 2 && (
                      <figcaption className="px-3 py-2 text-xs text-muted">
                        {i === 0 ? 'Start' : 'End'}
                      </figcaption>
                    )}
                  </figure>
                ))}
              </section>
            )}

            {ex.instructions.length > 0 && (
              <section aria-labelledby="steps-heading" className="flex flex-col gap-3">
                <h2 id="steps-heading" className="text-lg font-semibold">
                  How to do it
                </h2>
                <ol className="flex list-decimal flex-col gap-2 pl-5">
                  {ex.instructions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </section>
            )}

            <section aria-labelledby="swaps-heading" className="flex flex-col gap-3">
              <h2 id="swaps-heading" className="text-lg font-semibold">
                Suggested swaps
              </h2>
              {altsError === 'profile' ? (
                <p className="text-sm text-muted">
                  <Link href="/onboarding" className="font-medium text-accent hover:underline">
                    Set up your profile
                  </Link>{' '}
                  to see swaps that fit your equipment and limitations.
                </p>
              ) : altsError ? (
                <p className="text-sm text-danger">{altsError}</p>
              ) : !alts ? (
                <p className="text-sm text-muted">Loading…</p>
              ) : alts.alternatives.length === 0 ? (
                <p className="text-sm text-muted">
                  No swaps that fit your equipment and limitations yet.
                </p>
              ) : (
                <>
                  <ul className="grid gap-4 sm:grid-cols-2">
                    {alts.alternatives.map((a) => (
                      <ExerciseCardView key={a.id} exercise={a} flagUnchecked={hasLimitations}>
                        {swapLabels(a.tags).length > 0 && (
                          <ul className="flex flex-col gap-0.5 text-sm font-medium text-accent">
                            {swapLabels(a.tags).map((label) => (
                              <li key={label}>{label}</li>
                            ))}
                          </ul>
                        )}
                      </ExerciseCardView>
                    ))}
                  </ul>
                  <p className="text-xs text-muted">{alts.notice}</p>
                </>
              )}
            </section>

            {ex.source && (
              <p className="border-t border-line pt-6 text-xs text-muted">
                Exercise data and images: {ex.source}
                {ex.license && `, ${ex.license} (public domain)`}.
              </p>
            )}
          </>
        )}
      </main>
    </>
  );
}
