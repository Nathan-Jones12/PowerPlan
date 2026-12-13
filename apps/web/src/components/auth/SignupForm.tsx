'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ApiError, post, type User } from '@/lib/api';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { FormError } from '@/components/ui/FormError';
import { DISCLAIMER } from '@/components/Disclaimer';
import { useResetOnHide } from '@/lib/useResetOnHide';

export function SignupForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useResetOnHide(() => {
    setBusy(false);
    setError(null);
  });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await post<{ user: User }>('/api/auth/register', {
        email: form.get('email'),
        password: form.get('password'),
        displayName: form.get('displayName') || undefined,
        acceptedDisclaimer: form.get('acceptedDisclaimer') === 'on',
      });
      router.replace('/onboarding');
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <h1 className="title-band text-2xl font-extrabold tracking-wide">Create your account</h1>
      <FormError message={error} />
      <Field label="Name (optional)" name="displayName" autoComplete="given-name" maxLength={60} />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        hint="At least 8 characters."
        required
      />
      <div className="flex gap-3 rounded-lg border border-line p-3">
        <input
          id="acceptedDisclaimer"
          name="acceptedDisclaimer"
          type="checkbox"
          required
          className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
        />
        <label htmlFor="acceptedDisclaimer" className="text-sm">
          <span className="font-medium">I understand PowerPlan is not medical advice.</span>{' '}
          <span className="text-muted">{DISCLAIMER}</span>
        </label>
      </div>
      <Button type="submit" busy={busy}>
        {busy ? 'Creating account…' : 'Create account'}
      </Button>
      <p className="text-sm text-muted">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-accent underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
