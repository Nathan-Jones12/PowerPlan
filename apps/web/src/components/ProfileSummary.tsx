import Link from 'next/link';
import type { Profile } from '@/lib/api';
import { EXPERIENCE, GOAL_LABELS, LOCATIONS } from '@/lib/questionnaire';
import { formatHeight } from '@/lib/body';

/** Health notices first (they matter most), then a compact summary of the answers. */
export function ProfileSummary({ profile }: { profile: Profile }) {
  const experience = EXPERIENCE.find((x) => x.key === profile.experience)?.label;
  const location = LOCATIONS.find((x) => x.key === profile.location)?.label;
  const limitations = profile.limitations.map((l) => l.name).join(', ') || 'None';

  return (
    <div className="flex flex-col gap-4">
      {profile.readinessFlagged && (
        <div role="status" className="rounded-xl border border-accent bg-accent/5 p-4 text-sm">
          <p className="font-semibold">Please check with a doctor before you start training.</p>
          <p className="mt-1">
            You answered yes to at least one of the readiness questions. A doctor can tell you what
            kind of exercise is right for you.
          </p>
        </div>
      )}
      {profile.clearancePending.length > 0 && (
        <div role="status" className="rounded-xl border border-accent bg-accent/5 p-4 text-sm">
          <p className="font-semibold">Please check with a doctor before you start</p>
          <p className="mt-1">
            For: {profile.clearancePending.join(', ')}. You can build and start a plan, but we
            strongly recommend talking to a doctor first. Once a doctor has said it is OK for you to
            exercise, confirm it in{' '}
            <Link
              href="/onboarding"
              className="font-medium text-accent underline underline-offset-4"
            >
              your profile
            </Link>
            .
          </p>
        </div>
      )}

      <section
        aria-labelledby="profile-heading"
        className="rounded-xl border border-line bg-surface p-6"
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="profile-heading" className="text-lg font-semibold">
            Your profile
          </h2>
          <Link href="/onboarding" className="text-sm font-medium text-accent hover:underline">
            Edit
          </Link>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted">Goal</dt>
          <dd>{GOAL_LABELS[profile.goal]}</dd>
          <dt className="text-muted">Experience</dt>
          <dd>{experience}</dd>
          <dt className="text-muted">Where</dt>
          <dd>{location}</dd>
          <dt className="text-muted">Schedule</dt>
          <dd>
            {profile.daysPerWeek} day{profile.daysPerWeek === 1 ? '' : 's'} a week,{' '}
            {profile.sessionMinutes} min
          </dd>
          <dt className="text-muted">Limitations</dt>
          <dd>{limitations}</dd>
          <dt className="text-muted">Height</dt>
          <dd>{profile.heightCm ? formatHeight(profile.heightCm, profile.units) : 'Not set'}</dd>
          <dt className="text-muted">Units</dt>
          <dd>{profile.units}</dd>
        </dl>
      </section>
    </div>
  );
}
