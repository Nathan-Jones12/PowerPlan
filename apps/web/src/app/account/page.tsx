'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { AppHeader } from '@/components/AppHeader';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { FormError } from '@/components/ui/FormError';
import { useResetOnHide } from '@/lib/useResetOnHide';

export default function AccountPage() {
  const router = useRouter();
  const me = useMe();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useResetOnHide(() => {
    setBusy(false);
    setError(null);
  });

  async function deleteAccount(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get('password');
    setBusy(true);
    setError(null);
    try {
      await api('/api/me', { method: 'DELETE', body: JSON.stringify({ password }) });
      router.replace('/?deleted=1');
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 sm:px-8 py-10">
        <h1 className="title-band text-3xl font-extrabold tracking-wide">Account</h1>
        {me.status === 'ready' && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted">Email</dt>
            <dd>{me.me.user.email}</dd>
            <dt className="text-muted">Name</dt>
            <dd>{me.me.user.displayName ?? '—'}</dd>
            <dt className="text-muted">Profile</dt>
            <dd>
              <Link href="/onboarding" className="font-medium text-accent hover:underline">
                {me.me.profile ? 'Edit goal, equipment and limitations' : 'Set up your profile'}
              </Link>
            </dd>
          </dl>
        )}

        <section
          aria-labelledby="delete-heading"
          className="rounded-xl border border-danger/40 p-6"
        >
          <h2 id="delete-heading" className="text-lg font-semibold">
            Delete account
          </h2>
          <p className="mt-1 text-sm text-muted">
            This permanently deletes your account, plans, workout history and measurements. It
            cannot be undone.
          </p>
          <form onSubmit={deleteAccount} className="mt-5 flex flex-col gap-4" noValidate>
            <FormError message={error} />
            <Field
              label="Enter your password to confirm"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
            <Button type="submit" variant="danger" busy={busy} className="self-start">
              {busy ? 'Deleting…' : 'Delete my account'}
            </Button>
          </form>
        </section>
      </main>
    </>
  );
}
