'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ApiError, post, type User } from '@/lib/api';
import { safeNext } from '@/lib/redirect';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { FormError } from '@/components/ui/FormError';
import { useResetOnHide } from '@/lib/useResetOnHide';

export function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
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
      await post<{ user: User }>('/api/auth/login', {
        email: form.get('email'),
        password: form.get('password'),
      });
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <h1 className="title-band text-2xl font-extrabold tracking-wide">Log in</h1>
      <FormError message={error} />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <Button type="submit" busy={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </Button>
      <p className="text-sm text-muted">
        New to PowerPlan?{' '}
        <Link href="/signup" className="font-medium text-accent underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
